import type { SocialPreviewV1 } from "@/apiv1/publications";
import { getLatestVersionId } from "@/hooks/useCommentVersions";
import { filterPublicationTypeTags } from "@/lib/utils";
import type { MediaAsset, Publication } from "@/types";

/** The PNG's size: the design's 1200×630, drawn at twice that. */
export const SOCIAL_PREVIEW_WIDTH = 2400;
export const SOCIAL_PREVIEW_HEIGHT = 1260;

/** The one layout we draw; Raven stores it as the settings' `type`. */
export const DEFAULT_SOCIAL_PREVIEW_TYPE = "org.thestacks.default/v1";

/** Bump when a renderer change changes the images it draws. */
const SOCIAL_PREVIEW_IMAGE_RENDERER_VERSION = 1;

/** The settings a preview is drawn from, without the response's links. */
export type SocialPreviewSettings = Omit<SocialPreviewV1, "links">;

/** For publications whose settings were never set, or couldn't be read. */
export const DEFAULT_SOCIAL_PREVIEW_SETTINGS: SocialPreviewSettings = {
  type: DEFAULT_SOCIAL_PREVIEW_TYPE,
  previewPubTypeText: null,
  previewTitleText: null,
  previewBylineText: null,
  previewFigureUrl: null
};

/** Raven's limits on the settings' text, in characters. */
export const SOCIAL_PREVIEW_MAX_LENGTH = {
  previewPubTypeText: 100,
  previewTitleText: 255,
  previewBylineText: 255
} as const;

/**
 * The formats the renderer draws. Raven also stores WebP, which satori can't
 * draw: the image would quietly fall back to the layout without a figure.
 */
const FIGURE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/svg+xml"
]);

/** The publication's images that the preview can show as its figure. */
export function socialPreviewFigures<
  T extends Pick<MediaAsset, "kind" | "mimeType">
>(assets: readonly T[]): T[] {
  return assets.filter(
    (asset) =>
      asset.kind === "image" &&
      FIGURE_MIME_TYPES.has(asset.mimeType.split(";")[0]!.trim().toLowerCase())
  );
}

/**
 * The query parameters of the editor-only preview, by setting. A parameter
 * left out means the default; an empty label or byline hides it.
 */
const PREVIEW_PARAMS = {
  previewPubTypeText: "label",
  previewTitleText: "title",
  previewBylineText: "byline",
  previewFigureUrl: "figure"
} as const satisfies Record<
  Exclude<keyof SocialPreviewSettings, "type">,
  string
>;

/**
 * The editor-only preview of settings that aren't saved yet. It's drawn with
 * the visitor's session and not cached.
 */
export function socialPreviewDraftPath(
  slug: string,
  settings: Omit<SocialPreviewSettings, "type">,
  revision?: number
): string {
  const query = new URLSearchParams({ preview: "" });
  for (const [key, param] of Object.entries(PREVIEW_PARAMS)) {
    const value = settings[key as keyof typeof PREVIEW_PARAMS];
    if (value !== null) query.set(param, value);
  }
  if (revision) query.set("rev", String(revision));
  return `/publications/${encodeURIComponent(slug)}/social-preview.png?${query}`;
}

/** The settings a {@link socialPreviewDraftPath} asks for. */
export function socialPreviewDraftSettings(
  query: URLSearchParams
): SocialPreviewSettings {
  const settings: SocialPreviewSettings = {
    ...DEFAULT_SOCIAL_PREVIEW_SETTINGS
  };
  for (const [key, param] of Object.entries(PREVIEW_PARAMS)) {
    settings[key as keyof typeof PREVIEW_PARAMS] = query.get(param);
  }
  // Like Raven: an empty title or figure means the default.
  settings.previewTitleText ||= null;
  settings.previewFigureUrl ||= null;
  return settings;
}

/** What a publication's preview defaults come from. */
export type SocialPreviewPublication = Pick<
  Publication,
  "slug" | "versions" | "tags" | "orgs"
>;

/**
 * The label and byline the image shows: the stored settings, else the
 * publication's type (its first type tag) and its organization, as the
 * publication's card and header show them. An empty string is kept: the
 * author turned the default off.
 */
export function socialPreviewLabels(
  settings: SocialPreviewSettings,
  publication: Pick<Publication, "tags" | "orgs">
): { pubTypeText: string | null; bylineText: string | null } {
  return {
    pubTypeText:
      settings.previewPubTypeText ??
      filterPublicationTypeTags(publication.tags ?? [])[0] ??
      null,
    bylineText:
      settings.previewBylineText ?? publication.orgs?.[0]?.name ?? null
  };
}

/**
 * The preview image's path. `v` changes whenever the image does: new
 * settings, a newly released version (whose title is the default), a new
 * type tag or organization, or a renderer change. Social sites cache images
 * by URL, so they fetch it again.
 */
export function socialPreviewImagePath(
  settings: SocialPreviewSettings,
  publication: SocialPreviewPublication
): string {
  const version = socialPreviewVersion(settings, publication);
  return `/publications/${encodeURIComponent(publication.slug)}/social-preview.png?v=${version}`;
}

/** The `?v=` of {@link socialPreviewImagePath}: changes whenever the image does. */
export function socialPreviewVersion(
  settings: SocialPreviewSettings,
  publication: SocialPreviewPublication
): string {
  const { pubTypeText, bylineText } = socialPreviewLabels(
    settings,
    publication
  );
  return hashString(
    JSON.stringify([
      SOCIAL_PREVIEW_IMAGE_RENDERER_VERSION,
      // Raven's v0 response leaves `latest_version_id` out; the published
      // versions are what it sends.
      getLatestVersionId(publication.versions),
      settings.type,
      pubTypeText,
      settings.previewTitleText,
      bylineText,
      settings.previewFigureUrl
    ])
  );
}

/** cyrb53: a fast, well-spread hash that runs the same in the browser and on the server. */
function hashString(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507);
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507);
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
