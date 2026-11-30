import { apiClient, unwrap } from "@/apiv1/client";
import type { components } from "@/apiv1/v1";
import { ResponseV1 } from "@/types/v1";

type Schemas = components["schemas"];

/** Where the document comes from. More source types will be added. */
export type ImportSource = Schemas["ImportSource"];

/**
 * What kind of document it is. Omit it (or send `auto`) to let the backend
 * detect the format from the source. More formats will be added.
 */
export type ImportFormat = Schemas["ImportFormat"];

/**
 * Where the document goes: a new draft (the default), or an existing
 * publication's draft, replacing its title, subtitle, abstract and body.
 */
export type ImportTarget = Schemas["ImportTarget"];

export type CreateImportRequest = Schemas["PostImportRequest"];

export type CreateImportResponse = Schemas["PostImportResponse"];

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
