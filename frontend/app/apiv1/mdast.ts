import { RequestError } from "@/api/errors";
import { createApiClient, unwrap } from "@/apiv1/client";
import {
  MDAST_SCHEMA_VERSION,
  MYST_AST_VERSION,
  toRenderableVersion
} from "@/lib/mystmd/versions";
import { ResponseV1 } from "@/types/v1";

export const MDAST_MEDIA_TYPE = "application/vnd.thestacks.mdast+json";

/**
 * Raven's MyST AST of a version (the contract is in the
 * `initial-myst-support` skill). Named here so the request says which
 * versions this renderer understands.
 */
export const MDAST_ACCEPT = `${MDAST_MEDIA_TYPE}; schema=${MDAST_SCHEMA_VERSION}; version=${MYST_AST_VERSION}`;

/** Asks for, and types responses as, the MyST AST rather than JSON. */
const mdastClient = createApiClient<typeof MDAST_MEDIA_TYPE>({
  headers: { Accept: MDAST_ACCEPT }
});
export type MdastClient = typeof mdastClient;

type GeneratedMdast =
  | ResponseV1<
      "/publications/p/{slug}/versions/{versionNumber}",
      "get",
      typeof MDAST_MEDIA_TYPE
    >
  | ResponseV1<"/publications/id/{id}/draft", "get", typeof MDAST_MEDIA_TYPE>;

/** A MyST AST node; `app/components/mystmd` reads it with myst-spec types. */
export interface MdastNode {
  type: string;
  children?: MdastNode[];
  [key: string]: unknown;
}

export type MdastMessage = NonNullable<GeneratedMdast["messages"]>[number];

/** The AST response, its `tree` a root with `abstract` and `body` blocks. */
export type PublicationMdast = Omit<GeneratedMdast, "tree"> & {
  tree: MdastNode;
};

/** The tree the renderer needs: a `root` node with a list of children. */
function isMdastRoot(value: unknown): value is MdastNode {
  return (
    typeof value === "object" &&
    value !== null &&
    "type" in value &&
    value.type === "root" &&
    "children" in value &&
    Array.isArray(value.children)
  );
}

/**
 * Returns `null` when Raven will not serve the AST (406: not MyST, or
 * switched off; 422: too large or failed to build) or sends a schema or tree
 * we do not know, so the caller falls back to the existing renderer.
 */
async function fetchMdast(
  request: Promise<{ data?: GeneratedMdast; response: Response }>
): Promise<PublicationMdast | null> {
  try {
    const { tree, ...data } = await unwrap(request);
    if (data.schema !== MDAST_SCHEMA_VERSION) {
      console.warn(
        `MyST AST schema ${data.schema} is not ${MDAST_SCHEMA_VERSION}; using the older renderer.`
      );
      return null;
    }
    if (!isMdastRoot(tree)) {
      console.warn("MyST AST has no root node; using the older renderer.");
      return null;
    }
    return await toRenderableVersion({ ...data, tree });
  } catch (error) {
    const status =
      error instanceof RequestError ? error.cause.response?.status : undefined;
    if (status === 406 || status === 422) return null;
    throw error;
  }
}

export function getPublicationMdast(
  slug: string,
  versionNumber: number,
  client: MdastClient = mdastClient
): Promise<PublicationMdast | null> {
  return fetchMdast(
    client.GET("/publications/p/{slug}/versions/{versionNumber}", {
      params: { path: { slug, versionNumber: `v${versionNumber}` } }
    })
  );
}

export function getDraftMdast(
  publicationUlid: string,
  client: MdastClient = mdastClient
): Promise<PublicationMdast | null> {
  return fetchMdast(
    client.GET("/publications/id/{id}/draft", {
      params: { path: { id: publicationUlid } }
    })
  );
}
