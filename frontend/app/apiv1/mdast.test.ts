// @vitest-environment node
// Node, so `apiClient` uses its SSR base URL, as the publication loader does.
import { RequestError } from "@/api/errors";
import v2 from "@test/fixtures/mystmd/sample.v2.mdast.json";
import v3 from "@test/fixtures/mystmd/sample.v3.mdast.json";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDraftMdast, getPublicationMdast, MDAST_ACCEPT } from "./mdast";

// `apiClient` looks up the global fetch per request, so stubbing it is enough.
const fetchMock = vi.fn<(request: Request) => Promise<Response>>();

beforeEach(() => vi.stubGlobal("fetch", fetchMock));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockReset();
});

/** An AST response labelled with the body's own schema and version. */
function mdastResponse(body: {
  schema: number;
  version: number;
  tree: unknown;
}): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "Content-Type": `application/vnd.thestacks.mdast+json; schema=${body.schema}; version=${body.version}`
    }
  });
}

function sentRequest(): Request {
  return fetchMock.mock.calls[0]![0];
}

describe("MyST AST requests", () => {
  it("name the schema and version this renderer understands", async () => {
    fetchMock.mockResolvedValue(mdastResponse(v3));

    expect(await getPublicationMdast("ravens", 2)).toEqual(v3);
    expect(sentRequest().url).toBe(
      "http://localhost/api/v1/publications/p/ravens/versions/v2"
    );
    expect(sentRequest().headers.get("Accept")).toBe(MDAST_ACCEPT);
    expect(MDAST_ACCEPT).toBe(
      "application/vnd.thestacks.mdast+json; schema=1; version=3"
    );
  });

  it("address the draft by publication ULID and upgrade an older AST", async () => {
    fetchMock.mockResolvedValue(mdastResponse(v2));

    expect(await getDraftMdast("01J0000000000000000000000A")).toEqual(v3);
    expect(sentRequest().url).toBe(
      "http://localhost/api/v1/publications/id/01J0000000000000000000000A/draft"
    );
    expect(sentRequest().headers.get("Accept")).toBe(MDAST_ACCEPT);
  });

  it("encode the slug as one path segment", async () => {
    fetchMock.mockResolvedValue(mdastResponse(v3));

    await getPublicationMdast("a/b c", 1);

    expect(sentRequest().url).toBe(
      "http://localhost/api/v1/publications/p/a%2Fb%20c/versions/v1"
    );
  });

  it.each([406, 422])("fall back on %i", async (status) => {
    fetchMock.mockResolvedValue(new Response(null, { status }));

    expect(await getPublicationMdast("ravens", 1)).toBeNull();
  });

  it("fall back on a schema they do not know", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValue(mdastResponse({ ...v3, schema: 2 }));

    expect(await getPublicationMdast("ravens", 1)).toBeNull();
  });

  it.each([
    ["no node", {}],
    ["a paragraph root", { type: "paragraph", children: [] }],
    ["non-array children", { type: "root", children: {} }]
  ])("fall back on a tree with %s", async (_, tree) => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchMock.mockResolvedValue(mdastResponse({ ...v3, tree }));

    expect(await getPublicationMdast("ravens", 1)).toBeNull();
  });

  it("pass other errors on", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 500 }));

    await expect(getPublicationMdast("ravens", 1)).rejects.toBeInstanceOf(
      RequestError
    );
  });
});
