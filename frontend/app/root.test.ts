// @vitest-environment node
import { serverApiContext } from "@/server/api.server";
import { RouterContextProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loader, middleware } from "./root";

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

const url = "https://thestacks.org/";
const cookie = "__Secure-better-auth.session_token=abc";

function routeArgs(context: RouterContextProvider) {
  const request = new Request(url, { headers: { cookie } });
  return { context, request, params: {}, pattern: "/", url: new URL(url) };
}

/** Runs the root middleware for an end-user's request, then `next`. */
async function runMiddleware(
  context: RouterContextProvider,
  next: () => Promise<Response>
): Promise<Response> {
  return (await middleware[0]!(routeArgs(context), next)) as Response;
}

describe("the root middleware", () => {
  it("passes the backend's Set-Cookie headers back to the browser", async () => {
    const user = { id: 1, username: "ada" };
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.append("Set-Cookie", "session=refreshed");
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ user }), { headers })
    );
    const context = new RouterContextProvider();

    const response = await runMiddleware(context, async () => {
      const profile = await loader(routeArgs(context));
      expect(profile).toEqual({
        profile: { user, unauthorized: false, error: null }
      });
      return new Response("page");
    });

    expect(fetchMock.mock.calls[0]![0].headers.get("cookie")).toBe(cookie);
    expect(response.headers.getSetCookie()).toEqual(["session=refreshed"]);
  });

  it("gives loaders a server API for this request", async () => {
    const context = new RouterContextProvider();

    await runMiddleware(context, async () => {
      expect(context.get(serverApiContext).getProfile).toBeInstanceOf(Function);
      return new Response("page");
    });
  });
});
