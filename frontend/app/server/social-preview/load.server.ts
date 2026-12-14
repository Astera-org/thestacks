import { isNotFound } from "@/api/errors";
import type { ApiClient } from "@/apiv1/client";
import { getSocialPreviewBySlug } from "@/apiv1/publications";
import {
  DEFAULT_SOCIAL_PREVIEW_SETTINGS,
  type SocialPreviewSettings
} from "@/lib/socialPreview";
import { ravenApiUrl } from "@/server/api.server";
import { imageSize } from "image-size";
import type { PreviewFigure } from "./render.server";

const TIMEOUT_MS = 10_000;
/** Large enough for any figure, small enough to draw quickly. */
const MAX_FIGURE_BYTES = 10 * 1024 * 1024;

/** The formats satori draws, by image-size's type names. */
const FIGURE_MEDIA_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  gif: "image/gif",
  svg: "image/svg+xml"
};

/**
 * A publication's preview settings. Settings that can't be read fall back to
 * the defaults, so the preview still draws.
 */
export async function fetchSocialPreviewSettings(
  slug: string,
  client: ApiClient
): Promise<SocialPreviewSettings> {
  try {
    return await getSocialPreviewBySlug(slug, client);
  } catch (error) {
    if (!isNotFound(error)) {
      console.warn(
        `Couldn't read the social preview settings of ${slug}`,
        error
      );
    }
    return DEFAULT_SOCIAL_PREVIEW_SETTINGS;
  }
}

/**
 * The figure for the preview's card, or null if it can't be drawn. Raven only
 * accepts its own files as figures; a relative URL is one of its `/api` files.
 */
export async function fetchPreviewFigure(
  figureUrl: string
): Promise<PreviewFigure | null> {
  try {
    const url = new URL(figureUrl, ravenApiUrl());
    const response = await fetch(url, {
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`status ${response.status}`);
    if (Number(response.headers.get("Content-Length")) > MAX_FIGURE_BYTES) {
      throw new Error("too large");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > MAX_FIGURE_BYTES) throw new Error("too large");

    const { width, height, type } = imageSize(bytes);
    const mediaType = type ? FIGURE_MEDIA_TYPES[type] : undefined;
    if (!mediaType || !width || !height) {
      throw new Error(`can't draw an image of type ${type ?? "unknown"}`);
    }
    return {
      src: `data:${mediaType};base64,${Buffer.from(bytes).toString("base64")}`,
      width,
      height
    };
  } catch (error) {
    console.warn(`Couldn't load the social preview figure ${figureUrl}`, error);
    return null;
  }
}
