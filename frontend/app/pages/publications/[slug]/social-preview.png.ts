import { createV0Http } from "@/api/client";
import { isForbidden, isNotFound } from "@/api/errors";
import {
  getDraft,
  getPublication,
  getUserPubPermissions
} from "@/api/publications";
import { createApiClient } from "@/apiv1/client";
import { getSocialPreviewBySlug } from "@/apiv1/publications";
import { markdownToText } from "@/lib/markdown";
import {
  socialPreviewDraftSettings,
  socialPreviewLabels,
  socialPreviewVersion,
  type SocialPreviewSettings
} from "@/lib/socialPreview";
import { ravenApiUrl, serverApiContext } from "@/server/api.server";
import {
  fetchPreviewFigure,
  fetchSocialPreviewSettings
} from "@/server/social-preview/load.server";
import { renderSocialPreview } from "@/server/social-preview/render.server";
import type { Publication } from "@/types";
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
export async function loader({ context, params, request }: Route.LoaderArgs) {
  if (new URL(request.url).searchParams.has("preview")) {
    return previewLoader({ context, params, request });
  }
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

  const { png, figure } = await draw(settings, publication);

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

const PRIVATE_CACHE = "private, no-store";

/**
 * `?preview`: settings that aren't saved yet, from the query (see
 * `socialPreviewDraftPath`), for the editor's preview. Drawn with the
 * visitor's session, so only for those who can edit the publication, and
 * never cached. Before the first release, the defaults come from the draft.
 */
async function previewLoader({
  context,
  params,
  request
}: Pick<Route.LoaderArgs, "context" | "params" | "request">) {
  const { apiClient, v0Http } = context.get(serverApiContext);
  const respond = (status: number, body: string) =>
    new Response(body, {
      status,
      headers: { "Cache-Control": PRIVATE_CACHE }
    });

  let publication: Publication;
  try {
    const permissions = await getUserPubPermissions(params.slug, v0Http);
    if (!permissions.can_edit) return respond(403, "Forbidden");
    publication = await getPublication(params.slug, undefined, v0Http);
  } catch (error) {
    if (isNotFound(error)) return respond(404, "Not found");
    if (isForbidden(error)) return respond(403, "Forbidden");
    return respond(503, "Service unavailable");
  }

  const settings = socialPreviewDraftSettings(
    new URL(request.url).searchParams
  );
  // Only the publication's own images, or the figure already saved (Raven
  // checked it's a file we store, which needn't be among the pub's images):
  // the figure is fetched from here, so any other URL would have the server
  // fetch whatever it names.
  if (settings.previewFigureUrl) {
    const figureUrl = settings.previewFigureUrl;
    const isOwn = (assets: Publication["mediaAssets"] | undefined) =>
      (assets ?? []).some((asset) => asset.publicUrl === figureUrl);
    const allowed =
      isOwn(publication.mediaAssets) ||
      (await getSocialPreviewBySlug(params.slug, apiClient).then(
        (saved) => saved.previewFigureUrl === figureUrl,
        () => false
      )) ||
      isOwn(
        await getDraft(params.slug, v0Http).then(
          (draft) => draft.publication.mediaAssets,
          () => undefined
        )
      );
    if (!allowed)
      return respond(400, "The figure isn't one of the pub's images");
  }

  const { png } = await draw(settings, publication);
  return new Response(new Uint8Array(png), {
    headers: { "Content-Type": "image/png", "Cache-Control": PRIVATE_CACHE }
  });
}

/** The image for `settings`, with the publication's defaults filled in. */
async function draw(settings: SocialPreviewSettings, publication: Publication) {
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
  return { png, figure };
}
