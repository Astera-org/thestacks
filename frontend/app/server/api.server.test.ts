// @vitest-environment node
import { RequestError } from "@/api/errors";
import { unwrap } from "@/apiv1/client";
import { MDAST_ACCEPT } from "@/apiv1/mdast";
import type { User } from "@/types";
import {
  AxiosError,
  type AxiosAdapter,
  type AxiosResponse,
  type InternalAxiosRequestConfig
} from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createServerApi,
  hasSessionCookie,
  ravenApiUrl,
  type ServerApi
} from "./api.server";

const fetchMock = vi.fn<(request: Request) => Promise<Response>>();

beforeEach(() => {
  vi.stubEnv("BACKEND_URL", "http://raven.test");
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

/** A better-auth session cookie as the browser sends it over HTTPS. */
const SESSION_COOKIE = "_vercel_jwt=x; __Secure-better-auth.session_token=abc";

/** The end-user's request to the site, as the root middleware receives it. */
function endUserRequest(cookie?: string): Request {
  return new Request("https://thestacks.org/", {
    headers: cookie ? { cookie } : {}
  });
}

function json(status: number, body: unknown, setCookies: string[] = []) {
  const headers = new Headers({ "Content-Type": "application/json" });
  for (const cookie of setCookies) headers.append("Set-Cookie", cookie);
  return new Response(JSON.stringify(body), { status, headers });
}

function sentRequest(): Request {
  return fetchMock.mock.calls[0]![0];
}

/** Replaces the v0 client's transport, answering every request with `status`. */
function stubV0(api: ServerApi, status: number, setCookies: string[] = []) {
  const adapter = vi.fn<AxiosAdapter>(
    async (config: InternalAxiosRequestConfig) => {
      const response: AxiosResponse = {
        data: {},
        status,
        statusText: "",
        headers: { "set-cookie": setCookies },
        config
      };
      if (status >= 400) {
        throw new AxiosError(
          "Request failed",
          AxiosError.ERR_BAD_RESPONSE,
          config,
          {},
          response
        );
      }
      return response;
    }
  );
  api.v0Http.defaults.adapter = adapter;
  return adapter;
}

describe("ravenApiUrl", () => {
  it("is the backend's /api URL", () => {
    expect(ravenApiUrl()).toBe("http://raven.test/api");
  });

  it("throws when BACKEND_URL is not set", () => {
    vi.stubEnv("BACKEND_URL", "");

    expect(() => ravenApiUrl()).toThrow("BACKEND_URL is not set");
  });
});

describe("the server's v1 client", () => {
  it("calls the backend directly with the end-user's cookie", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], pagination: {} }));
    const { api } = createServerApi(endUserRequest("session=abc"));

    await unwrap(
      api.apiClient.GET("/users", { params: { query: { q: "ada" } } })
    );

    expect(sentRequest().url).toBe("http://raven.test/api/v1/users?q=ada");
    expect(sentRequest().headers.get("cookie")).toBe("session=abc");
  });

  it("sends no cookie for an anonymous end-user", async () => {
    fetchMock.mockResolvedValue(json(200, { items: [], pagination: {} }));
    const { api } = createServerApi(endUserRequest());

    await unwrap(api.apiClient.GET("/users"));

    expect(sentRequest().headers.has("cookie")).toBe(false);
  });

  it("collects the backend's Set-Cookie headers", async () => {
    fetchMock.mockResolvedValue(
      json(200, { items: [], pagination: {} }, ["a=1", "b=2"])
    );
    const { api, setCookies } = createServerApi(endUserRequest("session=abc"));

    await unwrap(api.apiClient.GET("/users"));

    expect(setCookies).toEqual(["a=1", "b=2"]);
  });

  it("asks for the MyST AST with the end-user's cookie", async () => {
    fetchMock.mockResolvedValue(json(200, {}));
    const { api } = createServerApi(endUserRequest("session=abc"));

    await api.mdastClient.GET(
      "/publications/p/{slug}/versions/{versionNumber}",
      { params: { path: { slug: "ravens", versionNumber: "v2" } } }
    );

    expect(sentRequest().url).toBe(
      "http://raven.test/api/v1/publications/p/ravens/versions/v2"
    );
    expect(sentRequest().headers.get("Accept")).toBe(MDAST_ACCEPT);
    expect(sentRequest().headers.get("cookie")).toBe("session=abc");
  });

  it("keeps each end-user's cookies to their own request", async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, { items: [], pagination: {} }, ["first=1"])
    );
    const first = createServerApi(endUserRequest("session=first"));
    const second = createServerApi(endUserRequest("session=second"));

    await unwrap(first.api.apiClient.GET("/users"));

    expect(first.setCookies).toEqual(["first=1"]);
    expect(second.setCookies).toEqual([]);
  });
});

describe("the server's v0 client", () => {
  it("calls the backend directly with the end-user's cookie", async () => {
    const { api } = createServerApi(endUserRequest("session=abc"));
    const adapter = stubV0(api, 200);

    await api.v0Http.get("/publications");

    const config = adapter.mock.calls[0]![0];
    expect(config.baseURL).toBe("http://raven.test/api");
    expect(config.headers.get("cookie")).toBe("session=abc");
  });

  it("collects the backend's Set-Cookie headers", async () => {
    const { api, setCookies } = createServerApi(endUserRequest("session=abc"));
    stubV0(api, 200, ["a=1"]);

    await api.v0Http.get("/publications");

    expect(setCookies).toEqual(["a=1"]);
  });

  it("collects Set-Cookie headers from a failed request too", async () => {
    const { api, setCookies } = createServerApi(endUserRequest("session=abc"));
    stubV0(api, 401, ["session=; Max-Age=0"]);

    await expect(api.v0Http.get("/publications")).rejects.toBeInstanceOf(
      RequestError
    );
    expect(setCookies).toEqual(["session=; Max-Age=0"]);
  });
});

describe("getProfile", () => {
  const user = { id: 1, username: "ada" } as User;

  it("skips the request for an anonymous end-user", async () => {
    const { api } = createServerApi(endUserRequest());

    expect(await api.getProfile()).toEqual({
      user: null,
      unauthorized: false,
      error: null
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("skips the request when no cookie is a session cookie", async () => {
    const { api } = createServerApi(
      endUserRequest("_vercel_jwt=abc; better-auth.session_data=def")
    );

    expect(await api.getProfile()).toEqual({
      user: null,
      unauthorized: false,
      error: null
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("loads the end-user's profile with their cookie", async () => {
    fetchMock.mockResolvedValue(json(200, { user }, ["session=refreshed"]));
    const { api, setCookies } = createServerApi(endUserRequest(SESSION_COOKIE));

    expect(await api.getProfile()).toEqual({
      user,
      unauthorized: false,
      error: null
    });
    expect(sentRequest().url).toBe("http://raven.test/api/auth/me");
    expect(sentRequest().headers.get("cookie")).toBe(SESSION_COOKIE);
    expect(sentRequest().headers.get("Accept")).toBe("application/json");
    expect(setCookies).toEqual(["session=refreshed"]);
  });

  it("reports a session the backend rejects", async () => {
    fetchMock.mockResolvedValue(json(401, {}));
    const { api } = createServerApi(endUserRequest(SESSION_COOKIE));

    expect(await api.getProfile()).toEqual({
      user: null,
      unauthorized: true,
      error: null
    });
  });

  it("reports other failed responses as an error", async () => {
    fetchMock.mockResolvedValue(json(500, {}));
    const { api } = createServerApi(endUserRequest(SESSION_COOKIE));

    expect(await api.getProfile()).toEqual({
      user: null,
      unauthorized: false,
      error: "Failed to load account profile (500)."
    });
  });

  it("reports an unreachable backend as an error", async () => {
    fetchMock.mockRejectedValue(new TypeError("fetch failed"));
    const { api } = createServerApi(endUserRequest(SESSION_COOKIE));

    expect(await api.getProfile()).toEqual({
      user: null,
      unauthorized: false,
      error: "Failed to load account profile."
    });
  });
});

describe("hasSessionCookie", () => {
  it.each([
    ["better-auth.session_token=abc", true],
    ["__Secure-better-auth.session_token=abc", true],
    ["a=1; better-auth.session_token=abc", true],
    ["a=1;better-auth.session_token=abc", true],
    ["_vercel_jwt=abc", false],
    ["better-auth.session_data=abc", false],
    ["x-better-auth.session_token=abc", false],
    ["", false],
    [null, false]
  ])("%j → %s", (cookie, expected) => {
    expect(hasSessionCookie(cookie)).toBe(expected);
  });
});
