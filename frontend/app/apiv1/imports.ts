import { apiClient, unwrap } from "@/apiv1/client";
import type { components } from "@/apiv1/v1";
import { ResponseV1 } from "@/types/v1";

type Schemas = components["schemas"];

type CreateImportRequest = Schemas["PostImportRequest"];

type CreateImportResponse = Schemas["PostImportResponse"];

export async function createImport(
  payload: CreateImportRequest
): Promise<CreateImportResponse> {
  return unwrap(apiClient.POST("/imports", { body: payload }));
}

/** Where an import's media came from: a link in the doc, or a file in it. */
export type ImportUploadSource = Schemas["MediaUploadSource"];

export type ImportStatusResponse = ResponseV1<"/imports/{id}", "get">;

/** One media file an import is copying into Raven's storage. */
export type ImportUpload = ImportStatusResponse["uploads"][number];

export async function getImport(
  importId: string
): Promise<ImportStatusResponse> {
  return unwrap(
    apiClient.GET("/imports/{id}", { params: { path: { id: importId } } })
  );
}

/** What the server can import, and how to give it access to a private file. */
export type ImportersResponse = Schemas["ImportersResponse"];

export async function getImporters(): Promise<ImportersResponse> {
  return unwrap(apiClient.GET("/importers"));
}

/**
 * The address to share a private file with, for the provider that handles
 * `host`; undefined when the server can only read public files there.
 */
export function shareAddressFor(
  importers: ImportersResponse,
  host: string
): string | undefined {
  const provider = importers.providers.find((p) => p.hosts.includes(host));
  const share = provider?.access.find((a) => a.type === "share");
  return share?.principal;
}
