import { http } from "@/api/client";
import { Organization, PaginatedPublications, User } from "@/types";
import { AxiosInstance } from "axios";

export async function getUser(
  username: string,
  client: AxiosInstance = http
): Promise<User> {
  const res = await client.get<User>(`/users/${username}`);
  return res.data;
}

/**
 * Find potential user matches by a free-form identifier.
 * GET /users/match?id=<term>
 */
export async function matchUsers(term: string): Promise<User[]> {
  const res = await http.get<User[]>("/users/match", { params: { id: term } });
  return res.data;
}

/**
 * List organizations a user belongs to.
 * GET /users/:id/orgs -> Organization[]
 */
export async function getUserOrganizations(
  id: number
): Promise<Organization[]> {
  const res = await http.get<Organization[]>(`/users/${id}/orgs`);
  return res.data;
}

export async function updateUser(
  id: number,
  payload: Partial<User>
): Promise<User> {
  const res = await http.put<{ user_id: number } | User>(
    `/users/${id}`,
    payload
  );

  if ("user_id" in res.data && typeof res.data.user_id === "number") {
    const full = await http.get<User>(`/users/${res.data.user_id}`);
    return full.data;
  }
  return res.data as User;
}

/**
 * List all publications a given user contributed to.
 * GET /users/:id/publications is expected to return the same shape
 * as /publications/ (PaginatedPublications).
 */
export async function getUserPublications(
  id: number,
  params?: { page?: number; per_page?: number },
  client: AxiosInstance = http
): Promise<PaginatedPublications> {
  const res = await client.get<PaginatedPublications>(
    `/users/${id}/publications`,
    {
      params
    }
  );
  return res.data;
}

/**
 * Upload a new avatar for the given user.
 * Expects a File object. Returns `{ avatar_url: string }`.
 */
export async function uploadUserAvatar(
  userId: number,
  file: File
): Promise<{ avatar_url: string }> {
  const formData = new FormData();
  formData.append("avatar", file);
  const res = await http.post<{ avatar_url: string }>(
    `/users/${userId}/avatar`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" }
    }
  );
  return res.data;
}
