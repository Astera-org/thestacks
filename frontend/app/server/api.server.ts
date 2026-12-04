import { createV0Http } from "@/api/client";
import { createApiClient, type ApiClient } from "@/apiv1/client";
import { MDAST_ACCEPT, MDAST_MEDIA_TYPE, MdastClient } from "@/apiv1/mdast";
import type { User } from "@/types";
import { AxiosInstance } from "axios";
import { createContext } from "react-router";

/** The backend's `/api` URL, read at runtime so deployers set it per deployment. */
export function ravenApiUrl(): string {
  const backendUrl = process.env.BACKEND_URL;
  if (!backendUrl) throw new Error("BACKEND_URL is not set");
  return `${backendUrl}/api`;
}

export interface ProfileResult {
  user: User | null;
  /** The backend rejected the end-user's session cookie. */
  unauthorized: boolean;
  /** Set when the profile could not be loaded for another reason. */
  error: string | null;
}

export interface ServerApi {
  apiClient: ApiClient;
  mdastClient: MdastClient;
  /** @deprecated Temporary, until loaders' v0 wrappers move to v1. */
  v0Http: AxiosInstance;
  getProfile: () => Promise<ProfileResult>;
}

export const serverApiContext = createContext<ServerApi>();

/**
 * Whether a `Cookie` header carries a better-auth session token. Browsers
 * send other cookies too (Vercel's protection cookie, analytics, consent),
 * which say nothing about who is signed in. Better-auth adds the `__Secure-`
 * prefix over HTTPS.
 */
export function hasSessionCookie(cookie: string | null): cookie is string {
  return (
    !!cookie &&
    /(?:^|;\s*)(?:__Secure-)?better-auth\.session_token=/.test(cookie)
  );
}

/**
 * Clients for one incoming request. They forward the end-user's cookie to the
 * backend and collect any `Set-Cookie` it returns (e.g. a session refresh) so
 * the root middleware can pass them back to the browser.
 *
 * Never share these between requests: they carry one end-user's session.
 */
export function createServerApi(request: Request): {
  api: ServerApi;
  setCookies: string[];
} {
  const baseUrl = ravenApiUrl();
  const setCookies: string[] = [];
  const cookie = request.headers.get("cookie");

  const collectingFetch = async (input: Request): Promise<Response> => {
    const response = await fetch(input);
    setCookies.push(...response.headers.getSetCookie());
    return response;
  };

  const api: ServerApi = {
    apiClient: createApiClient({
      baseUrl: `${baseUrl}/v1`,
      fetch: collectingFetch,
      headers: cookie ? { cookie } : undefined
    }),
    mdastClient: createApiClient<typeof MDAST_MEDIA_TYPE>({
      baseUrl: `${baseUrl}/v1`,
      fetch: collectingFetch,
      headers: { Accept: MDAST_ACCEPT, ...(cookie ? { cookie } : undefined) }
    }),
    v0Http: createV0Http({
      baseURL: baseUrl,
      headers: cookie ? { cookie } : undefined,
      onSetCookie: (cookies) => setCookies.push(...cookies)
    }),
    async getProfile() {
      // No session cookie means no session, so skip the round trip for
      // anonymous end-users and crawlers. It also keeps `unauthorized` for
      // sessions the backend rejected: anonymous end-users often have other
      // cookies, and reporting them as rejected would sign out a session
      // they create on the page (AuthProvider acts on `unauthorized`).
      if (!hasSessionCookie(cookie)) {
        return { user: null, unauthorized: false, error: null };
      }
      try {
        const response = await collectingFetch(
          new Request(`${baseUrl}/auth/me`, {
            headers: { cookie, Accept: "application/json" },
            signal: request.signal
          })
        );
        if (response.status === 401) {
          return { user: null, unauthorized: true, error: null };
        }
        if (!response.ok) {
          return {
            user: null,
            unauthorized: false,
            error: `Failed to load account profile (${response.status}).`
          };
        }
        const { user } = (await response.json()) as { user: User };
        return { user, unauthorized: false, error: null };
      } catch {
        return {
          user: null,
          unauthorized: false,
          error: "Failed to load account profile."
        };
      }
    }
  };

  return { api, setCookies };
}
