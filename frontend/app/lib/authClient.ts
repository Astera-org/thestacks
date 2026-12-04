import {
  deviceAuthorizationClient,
  genericOAuthClient,
  usernameClient
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

/**
 * The browser's better-auth client. Requests are same-origin (`/api` is
 * proxied to the backend), so the session cookie is set on and sent to the
 * site's own domain.
 *
 * This module is still imported during SSR (e.g. `useSession` in
 * AuthProvider), but nothing may call it on the server: it has no end-user
 * cookie there. Server code reads the end-user through `serverApiContext`.
 */
export const authClient = createAuthClient({
  baseURL:
    typeof window === "undefined"
      ? undefined
      : `${window.location.origin}/api/auth2`,
  plugins: [usernameClient(), genericOAuthClient(), deviceAuthorizationClient()]
});

interface AuthClientError {
  code?: string | null;
  message?: string | null;
  statusText?: string | null;
}

// Messages for better-auth error codes whose default text isn't enough for
// users.
const AUTH_ERROR_MESSAGES: Record<string, string> = {
  // The server sends a new verification link whenever an unverified user
  // signs in (`emailVerification.sendOnSignIn`).
  EMAIL_NOT_VERIFIED:
    "Please verify your email address to log in. We have sent you a new verification link."
};

/**
 * Resolves an error returned by an `authClient` call (or thrown by one, once
 * wrapped in an `Error`) into a user-facing message.
 */
export function getAuthErrorMessage(
  error: AuthClientError | null | undefined,
  fallback: string
): string {
  const codeMessage = error?.code ? AUTH_ERROR_MESSAGES[error.code] : undefined;
  return codeMessage || error?.message || error?.statusText || fallback;
}
