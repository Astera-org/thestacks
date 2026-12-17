import { getPublication } from "@/api/publications";
import {
  getPublicationMdast,
  type MdastClient,
  type PublicationMdast
} from "@/apiv1/mdast";
import { resolveSidecarsForVersion } from "@/components/sidecars/resolveSidecars";
import { serverApiContext, type ServerApi } from "@/server/api.server";
import type { Publication } from "@/types";
import type { AxiosInstance } from "axios";
import {
  RouterContextProvider,
  type ShouldRevalidateFunctionArgs
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loader, shouldRevalidate } from "./index";

vi.mock("@/api/publications", () => ({ getPublication: vi.fn() }));
vi.mock("@/apiv1/mdast", () => ({ getPublicationMdast: vi.fn() }));
vi.mock("@/components/sidecars/resolveSidecars", () => ({
  resolveSidecarsForVersion: vi.fn()
}));

const mdast = { schema: 1, version: 3 } as PublicationMdast;
const v0Http = {} as AxiosInstance;
const mdastClient = {} as MdastClient;

function publication(format?: string): Publication {
  return {
    slug: "ravens",
    title: "Ravens",
    subtitle: null,
    abstract: "",
    version_number: 2,
    content: format ? { format } : undefined
  } as Publication;
}

function load() {
  const context = new RouterContextProvider();
  context.set(serverApiContext, { v0Http, mdastClient } as ServerApi);
  const url = "https://thestacks.org/publications/ravens";
  return loader({
    context,
    params: { slug: "ravens" },
    pattern: "/publications/:slug",
    request: new Request(url),
    url: new URL(url)
  });
}

afterEach(() => vi.clearAllMocks());

describe("the publication loader", () => {
  it("fetches the AST of a MyST publication", async () => {
    vi.mocked(getPublication).mockResolvedValue(publication("myst"));
    vi.mocked(getPublicationMdast).mockResolvedValue(mdast);

    expect((await load())?.mdast).toBe(mdast);
    expect(getPublicationMdast).toHaveBeenCalledWith("ravens", 2, mdastClient);
  });

  it("makes no AST request for other publications", async () => {
    vi.mocked(getPublication).mockResolvedValue(publication("gdoc"));

    expect((await load())?.mdast).toBeNull();
    expect(getPublicationMdast).not.toHaveBeenCalled();
  });

  it("falls back to the older renderer when the AST request fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(getPublication).mockResolvedValue(publication("myst"));
    vi.mocked(getPublicationMdast).mockRejectedValue(new Error("down"));

    expect((await load())?.mdast).toBeNull();
  });

  it("leaves the sidecars to the browser, after rendering", async () => {
    vi.mocked(getPublication).mockResolvedValue(publication("gdoc"));

    const data = await load();

    expect(resolveSidecarsForVersion).not.toHaveBeenCalled();
    expect(data).not.toHaveProperty("sidecars");
  });
});

const PAGE = "https://thestacks.org/publications/ravens";

function revalidates(
  from: string,
  to: string,
  extra: Partial<ShouldRevalidateFunctionArgs> = {}
): boolean {
  return shouldRevalidate({
    currentUrl: new URL(`${PAGE}${from}`),
    nextUrl: new URL(`${PAGE}${to}`),
    currentParams: {},
    nextParams: {},
    defaultShouldRevalidate: true,
    ...extra
  });
}

describe("shouldRevalidate", () => {
  it.each([
    ["choosing a body", "", "?body=r1"],
    ["switching bodies", "?body=r1", "?body=original"],
    ["dropping the body", "?body=r1", ""],
    ["switching bodies with other params", "?ref=a&body=r1", "?body=r2&ref=a"]
  ])("doesn't refetch for %s", (_, from, to) => {
    expect(revalidates(from, to)).toBe(false);
  });

  it.each([
    ["another param changes too", "?body=r1", "?body=r2&ref=a"],
    ["another version", "?body=r1", "/v2?body=r2"],
    ["the same URL", "?body=r1", "?body=r1"]
  ])("refetches when %s", (_, from, to) => {
    expect(revalidates(from, to)).toBe(true);
  });

  it("refetches after a form submission", () => {
    expect(revalidates("", "?body=r1", { formMethod: "POST" })).toBe(true);
  });

  it("leaves other navigations to the default", () => {
    expect(revalidates("", "?ref=a", { defaultShouldRevalidate: false })).toBe(
      false
    );
  });
});
