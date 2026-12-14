import { createV0Http } from "@/api/client";
import { isForbidden, isNotFound } from "@/api/errors";
import { getPublication } from "@/api/publications";
import { createApiClient } from "@/apiv1/client";
import { markdownToText } from "@/lib/markdown";
import { socialPreviewLabels, socialPreviewVersion } from "@/lib/socialPreview";
import { ravenApiUrl } from "@/server/api.server";
import {
  fetchPreviewFigure,
  fetchSocialPreviewSettings
} from "@/server/social-preview/load.server";
import { renderSocialPreview } from "@/server/social-preview/render.server";
import type { Route } from "./+types/social-preview.png";

/**
 * A week, not longer: `v` only changes if its hash covers every input and
 * SOCIAL_PREVIEW_IMAGE_RENDERER_VERSION is bumped, so a slip expires soon.
 */
const VERSIONED_CACHE = "public, max-age=604800, s-maxage=604800";
const UNVERSIONED_CACHE = "public, max-age=300, s-maxage=300";
/** For an image that may draw differently next time: its figure or settings failed to load. */
const INCOMPLETE_CACHE = "public, max-age=60, s-maxage=60";

/**
 * The image social sites show when a publication is shared. Pages link it
 * with `?v=`, which changes whenever the image does, so that URL is cached
 * for a week.
 */
export async function loader({ params, request }: Route.LoaderArgs) {
  // Without the visitor's session: the image is cached publicly, so it must
  // be what anyone sees.
  const v0Http = createV0Http({ baseURL: ravenApiUrl() });
  const apiClient = createApiClient({
    baseUrl: `${ravenApiUrl()}/v1`,
    headers: { Accept: "application/json" }
  });
  const settingsPromise = fetchSocialPreviewSettings(params.slug, apiClient);
  let publication: Awaited<ReturnType<typeof getPublication>> | null;
  try {
    publication = await getPublication(params.slug, undefined, v0Http);
  } catch (error) {
    // Only a missing or private publication is "not found"; anything else
    // (Raven down, a 5xx) must not be cached as one.
    if (!isNotFound(error) && !isForbidden(error)) {
      return new Response("Service unavailable", {
        status: 503,
        headers: { "Cache-Control": "no-store" }
      });
    }
    publication = null;
  }
  const settings = await settingsPromise;
  if (publication?.state !== "PUBLISHED") {
    return new Response("Not found", { status: 404 });
  }

  const [titleText, figure] = await Promise.all([
    settings.previewTitleText ??
      markdownToText(publication.title ?? "").then((text) => text.trim()),
    settings.previewFigureUrl
      ? fetchPreviewFigure(settings.previewFigureUrl)
      : null
  ]);
  const png = await renderSocialPreview({
    ...socialPreviewLabels(settings, publication),
    titleText,
    figure
  });

  // A `v` that doesn't match what was drawn (stale, or the settings couldn't
  // be read here or on the page) must not pin this image to that URL.
  const requestedVersion = new URL(request.url).searchParams.get("v");
  const cacheControl =
    settings.previewFigureUrl && !figure
      ? INCOMPLETE_CACHE
      : requestedVersion === null
        ? UNVERSIONED_CACHE
        : requestedVersion === socialPreviewVersion(settings, publication)
          ? VERSIONED_CACHE
          : INCOMPLETE_CACHE;
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": cacheControl }
  });
}
