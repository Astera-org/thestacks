import { http } from "@/api/client";
import { AxiosInstance } from "axios";

export async function getSitemap(
  headers?: Record<string, string>,
  client: AxiosInstance = http
): Promise<string> {
  const res = await client.get<string>("/sitemap", {
    responseType: "text",
    headers
  });
  return res.data;
}

export async function getSitemapPublications(
  headers?: Record<string, string>,
  client: AxiosInstance = http
): Promise<string> {
  const res = await client.get<string>("/sitemap/publications", {
    responseType: "text",
    headers
  });
  return res.data;
}

export async function getSitemapUsers(
  headers?: Record<string, string>,
  client: AxiosInstance = http
): Promise<string> {
  const res = await client.get<string>("/sitemap/users", {
    responseType: "text",
    headers
  });
  return res.data;
}

export async function getSitemapOrganizations(
  headers?: Record<string, string>,
  client: AxiosInstance = http
): Promise<string> {
  const res = await client.get<string>("/sitemap/organizations", {
    responseType: "text",
    headers
  });
  return res.data;
}
