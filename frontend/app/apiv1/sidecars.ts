import { apiClient, unwrap } from "@/apiv1/client";
import type { paths } from "@/apiv1/v1";
import { PublicationSidecarV1, ResponseV1 } from "@/types/v1";

/**
 * A page of the sidecars on every published version, without their `data`.
 * `undefined` for an empty 2xx body.
 */
export async function listPublicationSidecars(
  publicationId: string,
  {
    query,
    signal
  }: {
    query?: paths["/publications/id/{id}/sidecars"]["get"]["parameters"]["query"];
    signal?: AbortSignal;
  } = {}
): Promise<ResponseV1<"/publications/id/{id}/sidecars", "get"> | undefined> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/sidecars", {
      params: { path: { id: publicationId }, query },
      signal
    })
  );
}

/** A sidecar with its `data`; `undefined` for an empty 2xx body. */
export async function getSidecar(
  publicationId: string,
  sidecarId: string,
  { signal }: { signal?: AbortSignal } = {}
): Promise<PublicationSidecarV1 | undefined> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/sidecars/{sidecarId}", {
      params: { path: { id: publicationId, sidecarId } },
      signal
    })
  );
}
