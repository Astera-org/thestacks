/**
 * Browser helpers shared by the Playwright scripts: origin parsing, Vercel
 * deployment-protection bypass, and a workaround for tsx-compiled callbacks
 * passed to `page.evaluate`.
 */

import type { BrowserContext } from "playwright";

export function isLocal(origin: string): boolean {
  const { hostname } = new URL(origin);
  return hostname === "localhost" || hostname === "127.0.0.1";
}

/** Accepts `localhost:3000` or `my-preview.vercel.app` as well as full URLs. */
export function toOrigin(input: string): string {
  const withScheme = /^https?:\/\//.test(input)
    ? input
    : /^(localhost|127\.0\.0\.1)\b/.test(input)
      ? `http://${input}`
      : `https://${input}`;
  return new URL(withScheme).origin;
}

/**
 * The Vercel protection bypass header for `origin`, or nothing when no secret
 * is set or the origin is local. Callers decide which origins get it.
 */
export function bypassHeaders(origin: string): Record<string, string> {
  const secret = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  if (!secret || isLocal(origin)) return {};
  return { "x-vercel-protection-bypass": secret };
}

/**
 * Sends the bypass header on requests to `origin` only, never to other origins
 * or across redirects. Does nothing when {@link bypassHeaders} is empty.
 */
export async function routeBypass(context: BrowserContext, origin: string) {
  const headers = bypassHeaders(origin);
  if (Object.keys(headers).length === 0) return;
  await context.route("**/*", async (route) => {
    const request = route.request();
    if (new URL(request.url()).origin !== origin) {
      await route.continue();
      return;
    }
    // route.continue headers also follow cross-origin redirects. Fetch one
    // hop and fulfill it so the browser routes each redirect independently.
    const response = await route.fetch({
      headers: {
        ...request.headers(),
        ...headers,
        // Lets the browser keep the bypass in a cookie. Vercel answers with a
        // 307 that sets it, which the browser follows but a plain fetch can't.
        "x-vercel-set-bypass-cookie": "true",
      },
      maxRedirects: 0,
    });
    await route.fulfill({ response });
  });
}

/**
 * tsx compiles with esbuild's keepNames, which wraps functions passed to
 * page.evaluate in a `__name` helper that doesn't exist in the browser.
 */
export async function defineNameHelper(context: BrowserContext) {
  await context.addInitScript("globalThis.__name = (fn) => fn;");
}
