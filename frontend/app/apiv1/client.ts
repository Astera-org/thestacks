import { classifyResponse, networkApiError, RequestError } from "@/api/errors";
import type { paths } from "@/apiv1/v1";
import createClient, {
  type HeadersOptions,
  type Middleware
} from "openapi-fetch";

/* -------------------------------------------------------------------------- */
/* Base URL                                                                  */
/* -------------------------------------------------------------------------- */

declare const __API_BASE__: string;

/**
 * The same-origin v1 base used in the browser (`/api` is proxied to the
 * backend). It is relative, so it only works in the browser; server code gets
 * its clients from `serverApiContext` instead.
 */
export const API_BASE_URL = `${__API_BASE__}/v1`;

/* -------------------------------------------------------------------------- */
/* Typed fetch client (openapi-fetch)                                        */
/* -------------------------------------------------------------------------- */

/** `application/json`, or a JSON-based type such as the MyST AST's `…+json`. */
function isJsonResponse(response: Response): boolean {
  const mediaType = (response.headers.get("Content-Type") ?? "")
    .split(";")[0]!
    .trim()
    .toLowerCase();
  return mediaType === "application/json" || mediaType.endsWith("+json");
}

/**
 * Throws a `RequestError` for failed requests and non-JSON 2xx bodies;
 * lets aborted requests' errors through unchanged.
 */
const throwRequestErrors: Middleware = {
  async onResponse({ response, options }) {
    if (!response.ok) {
      const body = await response
        .clone()
        .json()
        .catch(() => null);
      throw new RequestError(classifyResponse(response.status, body), {
        response
      });
    }
    if (options.parseAs !== "json" || isJsonResponse(response)) {
      return undefined;
    }
    // An empty body (e.g. a 204) is fine; only read it when it isn't JSON.
    if ((await response.clone().text()) === "") return undefined;
    throw new RequestError(classifyResponse(response.status, null), {
      response
    });
  },
  onError({ error, request }) {
    // Returning nothing makes openapi-fetch rethrow the abort error as is.
    if (request.signal.aborted) return undefined;
    return new RequestError(networkApiError(), { error });
  }
};

interface ApiClientOptions {
  /** Defaults to the v1 API, same-origin in the browser and direct in SSR. */
  baseUrl?: string;
  /** Defaults to the global fetch, looked up per request. */
  fetch?: (request: Request) => Promise<Response>;
  /** Sent with every request, e.g. `Accept` or a forwarded SSR cookie. */
  headers?: HeadersOptions;
}

/**
 * A typed v1 client generated from the OpenAPI spec (`pnpm generate:api`)
 * that throws a `RequestError` for every failed request. Response bodies are
 * typed as `Media`, so send a matching `Accept` header.
 */
export function createApiClient<
  Media extends `${string}/${string}` = "application/json"
>({
  baseUrl = API_BASE_URL,
  fetch = (request) => globalThis.fetch(request),
  headers
}: ApiClientOptions = {}) {
  const client = createClient<paths, Media>({ baseUrl, fetch, headers });
  client.use(throwRequestErrors);
  return client;
}

/**
 * The browser's v1 client, which asks for JSON. Requests are same-origin
 * (`/api`, proxied to the backend), so the session cookie is sent by fetch's
 * default `credentials: "same-origin"`. Server code must use the per-request
 * client from `serverApiContext`, which forwards the end-user's cookie; this
 * one has a relative base URL and fails on the server.
 */
export const apiClient = createApiClient({
  headers: { Accept: "application/json" }
});

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * The data of a `createApiClient` request. The client has already thrown for
 * every failure, so a successful response with an empty body (e.g. a 204)
 * gives `undefined` rather than an error.
 */
export async function unwrap<T>(
  request: Promise<{ data?: T; response: Response }>
): Promise<T> {
  const { data } = await request;
  return data as T;
}
