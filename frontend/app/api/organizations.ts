import { http } from "@/api/client";
import { Organization, PaginatedPublications } from "@/types";
import { AxiosInstance } from "axios";

export async function getOrganization(
  slug: string,
  client: AxiosInstance = http
): Promise<Organization> {
  const res = await client.get<Organization>(`/orgs/${slug}`);
  return res.data;
}

export async function getOrgPublications(
  slug: string,
  params?: { page?: number; per_page?: number },
  client: AxiosInstance = http
): Promise<PaginatedPublications> {
  const res = await client.get<PaginatedPublications>(
    `/orgs/${slug}/publications`,
    {
      params
    }
  );
  return res.data;
}
