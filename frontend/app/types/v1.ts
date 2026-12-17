import type { paths } from "@/apiv1/v1";

/* -------------------------------------------------------------------------- */
/* Types generated from the v1 OpenAPI spec (app/apiv1/v1.d.ts)              */
/* -------------------------------------------------------------------------- */

type Content<T, Media extends string> = T extends { content: infer C }
  ? C[Media & keyof C]
  : never;

/** An operation's success (200 or 201) response body, JSON by default. */
export type ResponseV1<
  Path extends keyof paths,
  Method extends keyof paths[Path],
  Media extends string = "application/json"
> = paths[Path][Method] extends { responses: infer R }
  ? Content<R[200 & keyof R] | R[201 & keyof R], Media>
  : never;

export type LimitedUserV1 = ResponseV1<"/users", "get">["items"][number];

/** The JSON body an operation accepts. */
export type RequestV1<
  Path extends keyof paths,
  Method extends keyof paths[Path]
> = paths[Path][Method] extends { requestBody?: infer R }
  ? Content<NonNullable<R>, "application/json">
  : never;

type GeneratedPublication = ResponseV1<
  "/publications/id/{id}/draft",
  "get"
>["publication"];

type GeneratedContributor = GeneratedPublication["contributors"][number];

/**
 * A contributor. `orcid`, `username` and `iconColor` are not in the v1
 * response; they are only set on contributors added from a user search.
 */
export type ContributorV1 = GeneratedContributor & {
  orcid?: string | null;
  username?: string;
  iconColor?: string | null;
};

export type ContributorAffiliationV1 =
  GeneratedContributor["affiliations"][number];

/**
 * An org on a publication. `priority` is unset on orgs added in the editor;
 * the PATCH request takes only the org's id or slug.
 */
export type OrgOnPubV1 = Omit<
  GeneratedPublication["orgs"][number],
  "priority"
> & { priority?: number };

export type LinkedAssetV1 = GeneratedPublication["linkedAssets"][number];

/** A file stored by Raven and used by a publication version, e.g. an image. */
export type MediaAssetV1 = GeneratedPublication["mediaAssets"][number];

/** A DataCite subject sent with the pub's DOI metadata. */
export type DoiMetadataSubjectV1 = GeneratedPublication["subjects"][number];

type GeneratedImportDocument = NonNullable<
  GeneratedPublication["importDocument"]
>;

/** A problem the importer worked around rather than failing the import. */
export type ImportDiagnosticV1 = NonNullable<
  GeneratedImportDocument["diagnostics"]
>[number];

/** A span of a text field: 1-based lines and columns, end column exclusive. */
export type SourceRangeV1 = NonNullable<ImportDiagnosticV1["range"]>;

/** The text around a diagnostic's range when it was imported. */
export type DiagnosticExcerptV1 = NonNullable<ImportDiagnosticV1["excerpt"]>;

/** An imported field a draft edit can change. */
export type ImportedFieldV1 = NonNullable<
  GeneratedImportDocument["editedFields"]
>[number];

/** A publication version's current import, as the editor holds it. */
export interface ImportDocumentV1 extends Omit<GeneratedImportDocument, "id"> {
  /**
   * Null when the editor shows the import an earlier version was synced
   * from, because this draft has none of its own.
   */
  id: string | null;
  /**
   * Set by the editor (not the API) when this draft has no import of its own
   * and this is the doc an earlier version was last synced from.
   */
  publicationVersionNumber?: number;
}

/** A publication, with the contributor, import and org fields the editor adds. */
export type PublicationV1 = Omit<
  GeneratedPublication,
  "contributors" | "importDocument" | "orgs"
> & {
  contributors: ContributorV1[];
  importDocument?: ImportDocumentV1 | null;
  orgs: OrgOnPubV1[];
};

/** An organization that can be attached to a publication. */
export type CandidateOrgV1 = ResponseV1<
  "/publications/id/{id}/candidate-orgs",
  "get"
>["items"][number];

/** User authentication sessions */
export type UserSessionV1 = ResponseV1<
  "/users/me/sessions",
  "get"
>["items"][number];

/** A sidecar as listed: its type and version, without its `data`. */
export type PublicationSidecarSummaryV1 = ResponseV1<
  "/publications/id/{id}/sidecars",
  "get"
>["items"][number];

/** Client-defined data attached to a published version. */
export type PublicationSidecarV1 = ResponseV1<
  "/publications/id/{id}/sidecars/{sidecarId}",
  "get"
>;
