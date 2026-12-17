import { classifyResponse, RequestError } from "@/api/errors";
import {
  getDraft,
  getPublication,
  getUserPubPermissions
} from "@/api/publications";
import type { ApiClient } from "@/apiv1/client";
import { getSocialPreviewBySlug } from "@/apiv1/publications";
import { serverApiContext, type ServerApi } from "@/server/api.server";
import { fetchPreviewFigure } from "@/server/social-preview/load.server";
import { renderSocialPreview } from "@/server/social-preview/render.server";
import type { Publication } from "@/types";
import type { AxiosInstance } from "axios";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loader } from "./social-preview.png";

vi.mock("@/api/publications", () => ({
  getDraft: vi.fn(),
  getPublication: vi.fn(),
  getUserPubPermissions: vi.fn()
}));
vi.mock("@/apiv1/publications", () => ({
  getSocialPreviewBySlug: vi.fn()
}));
vi.mock("@/server/social-preview/load.server", () => ({
  fetchPreviewFigure: vi.fn(),
  fetchSocialPreviewSettings: vi.fn()
}));
vi.mock("@/server/social-preview/render.server", () => ({
  renderSocialPreview: vi.fn()
}));

const v0Http = {} as AxiosInstance;
const apiClient = {} as ApiClient;
const RELEASED_FIGURE = "https://media.example/released.png";
const DRAFT_FIGURE = "https://media.example/draft.png";
const SAVED_FIGURE = "/api/v1/files/saved.png";

function publication(mediaAssets: string[] = []): Publication {
  return {
    slug: "ravens",
    title: "Ravens *remember*",
    state: "PUBLISHED",
    tags: ["Result"],
    orgs: [{ slug: "acme", org_id: 1, name: "Acme Research" }],
    mediaAssets: mediaAssets.map((publicUrl) => ({ publicUrl }))
  } as unknown as Publication;
}

function load(query: string) {
  const context = new RouterContextProvider();
  context.set(serverApiContext, { apiClient, v0Http } as ServerApi);
  const url = `https://thestacks.org/publications/ravens/social-preview.png?${query}`;
  return loader({
    context,
    params: { slug: "ravens" },
    pattern: "/publications/:slug/social-preview.png",
    request: new Request(url),
    url: new URL(url)
  }) as Promise<Response>;
}

function httpError(status: number) {
  return new RequestError(classifyResponse(status, null), {});
}

beforeEach(() => {
  vi.mocked(getPublication).mockResolvedValue(publication([RELEASED_FIGURE]));
  vi.mocked(renderSocialPreview).mockResolvedValue(Buffer.from("png"));
  vi.mocked(fetchPreviewFigure).mockResolvedValue(null);
  vi.mocked(getSocialPreviewBySlug).mockResolvedValue({
    type: "org.thestacks.default/v1",
    previewPubTypeText: null,
    previewTitleText: null,
    previewBylineText: null,
    previewFigureUrl: SAVED_FIGURE,
    links: {}
  } as unknown as Awaited<ReturnType<typeof getSocialPreviewBySlug>>);
});

afterEach(() => vi.clearAllMocks());

describe("the social preview image's preview mode", () => {
  it("refuses visitors who can't edit the pub", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({});

    const response = await load("preview&title=Hi");

    expect(response.status).toBe(403);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(renderSocialPreview).not.toHaveBeenCalled();
  });

  it("reports a missing pub as not found", async () => {
    vi.mocked(getUserPubPermissions).mockRejectedValue(httpError(404));

    expect((await load("preview")).status).toBe(404);
  });

  it("draws the given values with the session, uncached", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });

    const response = await load("preview&label=&title=Hi");

    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("private, no-store");
    expect(getUserPubPermissions).toHaveBeenCalledWith("ravens", v0Http);
    expect(getPublication).toHaveBeenCalledWith("ravens", undefined, v0Http);
    expect(renderSocialPreview).toHaveBeenCalledWith({
      pubTypeText: "",
      titleText: "Hi",
      bylineText: "Acme Research",
      figure: null
    });
  });

  it("falls back to the defaults for values not given", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });

    await load("preview");

    expect(renderSocialPreview).toHaveBeenCalledWith({
      pubTypeText: "Result",
      titleText: "Ravens remember",
      bylineText: "Acme Research",
      figure: null
    });
  });

  it("draws a figure from the released version or the draft", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });
    vi.mocked(getDraft).mockResolvedValue({
      publication: publication([DRAFT_FIGURE]),
      validationErrors: []
    });

    for (const figure of [RELEASED_FIGURE, DRAFT_FIGURE]) {
      const query = new URLSearchParams({ preview: "", figure });
      expect((await load(query.toString())).status).toBe(200);
      expect(fetchPreviewFigure).toHaveBeenLastCalledWith(figure);
    }
  });

  it("draws the saved figure, even when it isn't one of the pub's images", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });
    vi.mocked(getDraft).mockRejectedValue(httpError(404));

    const query = new URLSearchParams({ preview: "", figure: SAVED_FIGURE });
    const response = await load(query.toString());

    expect(response.status).toBe(200);
    expect(getSocialPreviewBySlug).toHaveBeenCalledWith("ravens", apiClient);
    expect(fetchPreviewFigure).toHaveBeenLastCalledWith(SAVED_FIGURE);
  });

  it("refuses a figure when the saved settings can't be read", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });
    vi.mocked(getDraft).mockRejectedValue(httpError(404));
    vi.mocked(getSocialPreviewBySlug).mockRejectedValue(httpError(503));

    const query = new URLSearchParams({ preview: "", figure: SAVED_FIGURE });

    expect((await load(query.toString())).status).toBe(400);
    expect(fetchPreviewFigure).not.toHaveBeenCalled();
  });

  it("won't fetch a figure that isn't one of the pub's images", async () => {
    vi.mocked(getUserPubPermissions).mockResolvedValue({ can_edit: true });
    vi.mocked(getDraft).mockRejectedValue(httpError(404));

    const query = new URLSearchParams({
      preview: "",
      figure: "http://169.254.169.254/latest/meta-data"
    });
    const response = await load(query.toString());

    expect(response.status).toBe(400);
    expect(fetchPreviewFigure).not.toHaveBeenCalled();
  });
});
