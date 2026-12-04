// app/apiv0/client.ts
import { classifyError, RequestError } from "@/api/errors";
import axios, {
  type AxiosError,
  type AxiosInstance,
  type RawAxiosRequestHeaders
} from "axios";

declare const __API_BASE__: string;

/** The same-origin v0 base (`/api`, proxied to the backend). Browser only. */
export const API_BASE_URL = __API_BASE__;

export interface V0HttpOptions {
  baseURL: string;
  /** Sent with every request, e.g. a forwarded cookie during SSR. */
  headers?: RawAxiosRequestHeaders;
  /** Receives `Set-Cookie` headers. Only ever called on the server. */
  onSetCookie?: (cookies: string[]) => void;
}

function collectSetCookie(
  headers: unknown,
  onSetCookie: V0HttpOptions["onSetCookie"]
): void {
  const setCookie = (headers as Record<string, unknown> | undefined)?.[
    "set-cookie"
  ];
  if (onSetCookie && Array.isArray(setCookie) && setCookie.length > 0) {
    onSetCookie(setCookie);
  }
}

/**
 * A v0 axios client that throws a `RequestError` for every failed request.
 *
 * @deprecated Use the v1 `createApiClient`.
 */
export function createV0Http({
  baseURL,
  headers,
  onSetCookie
}: V0HttpOptions): AxiosInstance {
  const instance = axios.create({
    baseURL,
    headers: { "Content-Type": "application/json", ...headers }
  });
  instance.interceptors.response.use(
    (response) => {
      collectSetCookie(response.headers, onSetCookie);
      return response;
    },
    (error: AxiosError) => {
      collectSetCookie(error.response?.headers, onSetCookie);
      return Promise.reject(new RequestError(classifyError(error), error));
    }
  );
  return instance;
}

/**
 * The browser's v0 client. Server code uses `serverApiContext`.
 *
 * @deprecated Use the v1 `apiClient`.
 */
export const http: AxiosInstance = createV0Http({ baseURL: API_BASE_URL });
