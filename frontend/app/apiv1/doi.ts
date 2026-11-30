import { apiClient, unwrap } from "@/apiv1/client";
import { DoiAttributes } from "@/types/datacite";
import { ResponseV1 } from "@/types/v1";

export type MintDoiResponse = ResponseV1<"/publications/id/{id}/doi", "post">;
export async function mintDoi(idStr: string): Promise<MintDoiResponse> {
  return unwrap(
    apiClient.POST("/publications/id/{id}/doi", {
      params: { path: { id: idStr } }
    })
  );
}

export async function saveSelfManagedDoi(
  idStr: string,
  doi: string
): Promise<void> {
  await unwrap(
    apiClient.PUT("/publications/id/{id}/doi", {
      params: { path: { id: idStr } },
      body: { doi }
    })
  );
}

export async function getDoi(idStr: string): Promise<DoiAttributes | null> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/doi", {
      params: { path: { id: idStr } }
    })
  );
}

export type DoiEligibility = ResponseV1<
  "/publications/id/{id}/doi/eligibility",
  "get"
>;
export async function getDraftDoiEligibility(
  publicationId: string
): Promise<DoiEligibility> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/doi/eligibility", {
      params: { path: { id: publicationId } }
    })
  );
}
