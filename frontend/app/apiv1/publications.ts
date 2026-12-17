import { apiClient, type ApiClient, unwrap } from "@/apiv1/client";
import type { paths } from "@/apiv1/v1";
import { PublicationV1, RequestV1, ResponseV1 } from "@/types/v1";

export type DraftResponse = Omit<
  ResponseV1<"/publications/id/{id}/draft", "get">,
  "publication"
> & { publication: PublicationV1 };

export async function getDraftById(id: string): Promise<DraftResponse> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/draft", { params: { path: { id } } })
  );
}

/**
 * Code of the `validationErrors` warning sent when the requested slug was
 * taken and a free variant of it was stored instead. Informational only.
 */
export const SLUG_REPLACED_CODE = "slug_replaced";

export type PatchRequestV1 = RequestV1<"/publications/id/{id}", "patch">;

export type PatchResponseV1 = Omit<
  ResponseV1<"/publications/id/{id}", "patch">,
  "publication"
> & { publication: PublicationV1 };

export async function patchPublicationById(
  id: string,
  body: PatchRequestV1
): Promise<PatchResponseV1> {
  return unwrap(
    apiClient.PATCH("/publications/id/{id}", {
      params: { path: { id } },
      body
    })
  );
}

export async function deleteDraft(publicationId: string): Promise<void> {
  await unwrap(
    apiClient.DELETE("/publications/id/{id}/draft", {
      params: { path: { id: publicationId } }
    })
  );
}

/** A summary of the version just published, not the whole publication. */
export type PublishResponseV1 = ResponseV1<
  "/publications/id/{id}/publish",
  "post"
>;

export async function publishPublication(
  publicationId: string,
  note?: string | null
): Promise<PublishResponseV1> {
  return unwrap(
    apiClient.POST("/publications/id/{id}/publish", {
      params: { path: { id: publicationId } },
      body: { note }
    })
  );
}

/** A page of the user's drafts. */
export type PaginatedDraftsV1 = ResponseV1<"/publications/drafts", "get">;

export async function myDrafts(
  params?: paths["/publications/drafts"]["get"]["parameters"]["query"]
): Promise<PaginatedDraftsV1> {
  return unwrap(
    apiClient.GET("/publications/drafts", { params: { query: params } })
  );
}

export type CandidateOrgsResponseV1 = ResponseV1<
  "/publications/id/{id}/candidate-orgs",
  "get"
>;

/**
 * List organizations that can be attached to the given publication,
 * but are currently not linked.
 */
export async function getCandidateOrgs(
  publicationId: string
): Promise<CandidateOrgsResponseV1> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/candidate-orgs", {
      params: { path: { id: publicationId } }
    })
  );
}

type PostEditPublicationResponse = ResponseV1<
  "/publications/p/{slug}/draft",
  "post"
>;

export async function postEditPublication(
  slug: string
): Promise<PostEditPublicationResponse> {
  return unwrap(
    apiClient.POST("/publications/p/{slug}/draft", {
      params: { path: { slug } }
    })
  );
}

/** What the publication's social preview image shows. */
export type SocialPreviewV1 = ResponseV1<
  "/publications/p/{slug}/preview-image",
  "get"
>;

export async function getSocialPreviewBySlug(
  slug: string,
  client: ApiClient = apiClient
): Promise<SocialPreviewV1> {
  return unwrap(
    client.GET("/publications/p/{slug}/preview-image", {
      params: { path: { slug } },
      signal: AbortSignal.timeout(10_000)
    })
  );
}

export async function getSocialPreviewById(
  id: string
): Promise<SocialPreviewV1> {
  return unwrap(
    apiClient.GET("/publications/id/{id}/preview-image", {
      params: { path: { id } }
    })
  );
}

/** The new preview settings; fields left out are cleared. */
export type PutSocialPreviewRequestV1 = RequestV1<
  "/publications/id/{id}/preview-image",
  "put"
>;

/** Replaces the publication's preview settings; applies right away. */
export async function putSocialPreviewById(
  id: string,
  body: PutSocialPreviewRequestV1
): Promise<SocialPreviewV1> {
  return unwrap(
    apiClient.PUT("/publications/id/{id}/preview-image", {
      params: { path: { id } },
      body
    })
  );
}
