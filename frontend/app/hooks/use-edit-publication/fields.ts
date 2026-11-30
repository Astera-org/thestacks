import { PatchRequestV1 } from "@/apiv1/publications";
import { SUBTITLE_MAX_LEN } from "@/lib/validators/publications/publish";
import { PublicationV1 } from "@/types/v1";
import { z } from "zod";
import { FieldSpec } from "./types";

/** A licence the PATCH request accepts. */
export type RequestLicense = NonNullable<PatchRequestV1["license"]>;

/**
 * Every licence the PATCH request accepts. Keyed by the generated union, so a
 * licence added to or removed from the spec fails the build until it's
 * listed here.
 */
const LICENSE_KEYS: Record<RequestLicense, true> = {
  "CC BY": true,
  "CC BY-SA": true,
  "CC BY-ND": true,
  "CC BY-NC": true,
  "CC BY-NC-SA": true,
  "CC BY-NC-ND": true,
  CC0: true,
};

function isRequestLicense(value: string): value is RequestLicense {
  return Object.prototype.hasOwnProperty.call(LICENSE_KEYS, value);
}

export const FIELDS = {
  body: { schema: z.string() },
  title: { schema: z.string().max(255) },
  subtitle: { schema: z.string().max(SUBTITLE_MAX_LEN).nullable() },
  abstract: { schema: z.string().nullable() },
  slug: {
    schema: z.string(),
  },
  contributors: {
    schema: z.array(
      z.object({
        userId: z.string(),
        priority: z.int().nullable(),
        roles: z.array(z.string()),
      })
    ),
  },
  license: {
    schema: z.string().refine(isRequestLicense),
  },
  orgs: {
    schema: z.array(z.object({ orgId: z.string() })),
  },
  tags: {
    schema: z.array(z.string()),
  },
  // Only ever cleared; see PublicationPatchV1.
  importDocument: { schema: z.null() },
  // Mirrors PatchPublicationStrictSchema's `subjects` in raven.
  subjects: {
    schema: z
      .array(
        z.object({
          subject: z.string().min(1),
          subjectScheme: z.string().min(1).optional(),
        })
      )
      .min(1),
  },
  versionDesc: { schema: z.string().nullable() },
  feedbackFormEmbedSrc: { schema: z.string().max(255) },
  socialPostsEmbedSrc: { schema: z.string().max(255) },
  linkedAssets: {
    schema: z.array(
      z.object({
        type: z.string(),
        url: z.string(),
        name: z.string().nullable().optional(),
      })
    ),
  },
} as const satisfies Partial<Record<keyof PublicationV1, FieldSpec>>;

export type FieldName = keyof typeof FIELDS;

export const FIELD_NAMES = Object.keys(FIELDS) as FieldName[];

/**
 * Which change-page section owns each field, for per-section save status.
 * fields.test.ts checks every field belongs to exactly one section.
 */
export const SECTION_FIELDS = {
  content: ["abstract", "body", "importDocument", "subtitle", "title"],
  details: [
    "contributors",
    "feedbackFormEmbedSrc",
    "license",
    "linkedAssets",
    "orgs",
    "slug",
    "socialPostsEmbedSrc",
    "subjects",
    "tags",
  ],
  versionDescription: ["versionDesc"],
} as const satisfies Record<string, readonly FieldName[]>;

/** The values queued for a PATCH, in the shapes the editor holds them. */
type FieldValues = Partial<Pick<PublicationV1, FieldName>>;

/**
 * Builds a PATCH body from field values, picking only what the request takes
 * from each: e.g. a contributor's id, roles, byline and affiliation org ids,
 * not response-only fields such as its names or `priority`.
 */
export function toRequestBody(
  entries: Iterable<[FieldName, { value: FieldValues[FieldName] }]>
): PatchRequestV1 {
  const values: FieldValues = {};
  for (const [field, entry] of entries) {
    Object.assign(values, { [field]: entry.value });
  }

  const {
    body,
    contributors,
    importDocument,
    license,
    linkedAssets,
    orgs,
    title,
    ...sameShape
  } = values;
  const request: PatchRequestV1 = sameShape;
  // The field schemas reject anything else, so the checks only narrow types.
  if (title != null) request.title = title;
  if (body != null) request.body = body;
  if (license != null && isRequestLicense(license)) request.license = license;
  if (contributors) {
    request.contributors = contributors.map((c) => ({
      userId: c.userId,
      roles: c.roles,
      inByline: c.inByline ?? false,
      affiliations: c.affiliations.map((a) => a.orgId),
    }));
  }
  if (orgs) request.orgs = orgs.map((o) => ({ orgId: o.orgId }));
  if (linkedAssets) {
    // A null name is left out, so the request's "" default applies.
    request.linkedAssets = linkedAssets.map(({ type, url, name }) =>
      name == null ? { type, url } : { type, url, name }
    );
  }
  // The editor only ever clears the linked doc (a new one comes in through
  // the imports API), and a response-shaped import has no `body` to send.
  if (importDocument === null) request.importDocument = null;
  return request;
}
