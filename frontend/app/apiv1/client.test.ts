// @vitest-environment node
// Node, so the default `apiClient` uses its absolute SSR base URL.
import { RequestError } from "@/api/errors";
import { afterEach, describe, expect, expectTypeOf, it, vi } from "vitest";
import { apiClient, createApiClient, unwrap } from "./client";

const fetchMock = vi.fn<(request: Request) => Promise<Response>>();
const client = createApiClient({
  baseUrl: "http://localhost/api/v1",
  fetch: fetchMock,
  headers: { "X-Test": "yes" }
});

afterEach(() => fetchMock.mockReset());

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

function getImport() {
  return client.GET("/imports/{id}", { params: { path: { id: "i1" } } });
}

describe("v1 client", () => {
  it("asks for JSON from the default apiClient", async () => {
    const globalFetch = vi.fn<(request: Request) => Promise<Response>>();
    globalFetch.mockResolvedValue(json(200, { items: [], pagination: {} }));
    vi.stubGlobal("fetch", globalFetch);
    try {
      await apiClient.GET("/users", { params: { query: { q: "ada" } } });
    } finally {
      vi.unstubAllGlobals();
    }

    const request = globalFetch.mock.calls[0]![0];
    expect(request.url).toBe("http://localhost/api/v1/users?q=ada");
    expect(request.headers.get("Accept")).toBe("application/json");
  });

  it("returns the data of a 2xx response", async () => {
    const body = {
      publicationId: "p",
      versionId: "v",
      settled: true,
      uploads: []
    };
    fetchMock.mockResolvedValueOnce(json(200, body));

    const data = await unwrap(getImport());

    expect(data).toEqual(body);
    expect(data.settled).toBe(true);
    const request = fetchMock.mock.calls[0]![0];
    expect(request.url).toBe("http://localhost/api/v1/imports/i1");
    expect(request.headers.get("X-Test")).toBe("yes");
  });

  it("gives undefined, not an error, for an empty 204", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));

    const data = await unwrap(
      client.DELETE("/publications/id/{id}/draft", {
        params: { path: { id: "p1" } }
      })
    );

    expect(data).toBeUndefined();
    expectTypeOf(data).toEqualTypeOf<undefined>();
  });

  it("throws a RequestError carrying the response for a non-2xx", async () => {
    const response = json(404, {
      type: "application_error",
      errors: { import: { message: "Import not found" } }
    });
    fetchMock.mockResolvedValueOnce(response);

    const error = await getImport().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestError);
    expect((error as RequestError).apiError).toEqual({
      kind: "http",
      status: 404,
      message: "Import not found"
    });
    expect((error as RequestError).cause).toEqual({ response });
  });

  it("throws a network RequestError when the server can't be reached", async () => {
    const cause = new TypeError("fetch failed");
    fetchMock.mockRejectedValueOnce(cause);

    const error = await getImport().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestError);
    expect((error as RequestError).apiError.kind).toBe("network");
    expect((error as RequestError).cause).toEqual({ error: cause });
  });

  it("passes a cancelled request's error through, not as a network error", async () => {
    const controller = new AbortController();
    fetchMock.mockImplementationOnce((request) => {
      controller.abort();
      return Promise.reject(request.signal.reason);
    });

    const error = await client
      .GET("/imports/{id}", {
        params: { path: { id: "i1" } },
        signal: controller.signal
      })
      .catch((e: unknown) => e);

    expect(error).not.toBeInstanceOf(RequestError);
    expect(error).toBe(controller.signal.reason);
    expect((error as Error).name).toBe("AbortError");
  });

  it("throws a RequestError for a 2xx HTML page instead of JSON", async () => {
    const response = new Response("<!doctype html><title>Not the API</title>", {
      status: 200,
      headers: { "Content-Type": "text/html; charset=utf-8" }
    });
    fetchMock.mockResolvedValueOnce(response);

    const error = await getImport().catch((e: unknown) => e);

    expect(error).toBeInstanceOf(RequestError);
    expect((error as RequestError).apiError).toEqual({
      kind: "http",
      status: 200,
      message: "Something went wrong. Please try again."
    });
    expect((error as RequestError).cause).toEqual({ response });
  });

  it("accepts JSON-based media types such as the MyST AST's", async () => {
    const body = { schema: 1, version: 3 };
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.thestacks.mdast+json; schema=1; version=3"
        }
      })
    );

    expect(await unwrap(getImport())).toEqual(body);
  });
});
