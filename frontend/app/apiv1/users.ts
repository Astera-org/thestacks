import { apiClient, unwrap } from "@/apiv1/client";
import { ResponseV1 } from "@/types/v1";

type SearchUsersResponseV1 = ResponseV1<"/users", "get">;

/**
 * Find potential user matches by a free-form identifier.
 * GET /users?q=<term>
 */
export async function searchUsers(
  term: string
): Promise<SearchUsersResponseV1> {
  return unwrap(apiClient.GET("/users", { params: { query: { q: term } } }));
}

export async function getUserSessions() {
  const data = unwrap(apiClient.GET("/users/me/sessions"));
  return data;
}

export async function revokeUserSession(sessionId: string): Promise<void> {
  await apiClient.DELETE("/users/me/sessions/{id}", {
    params: { path: { id: sessionId } }
  });
}
