import type { Heading, Publication } from "@/types";
import type { PublicationSidecarV1 } from "@/types/v1";
import type { ComponentType, LazyExoticComponent } from "react";
import type { z } from "zod";

/** Where on the publication page a sidecar renders. */
export type SidecarSlotName =
  "page-overlay" | "before-body" | "replace-body" | "after-body";

/**
 * A sidecar in its handler's scope whose `data` passed the handler's schema,
 * with that handler to render it.
 */
export type ResolvedSidecar<T = unknown> = Omit<
  PublicationSidecarV1,
  "data"
> & {
  data: T;
  handler: SidecarHandler<T>;
};

/** What a sidecar may do on the page, rather than reach into its state. */
export interface SidecarActions {
  openComments: () => void;
  /** Opens comments; `markdown` fills the new-comment box once signed in. */
  prefillInComments: (markdown: string) => void;
}

export interface SidecarProps<T> {
  sidecar: ResolvedSidecar<T>;
  publication: Publication;
  actions: SidecarActions;
}

export interface SidecarHandler<T> {
  /**
   * The sidecar type it renders, e.g. `org.arcadia.gaps/v1`, which matches
   * only that version. Without one (`org.arcadia.gaps`), it matches every
   * version.
   */
  type: string;
  slot: SidecarSlotName;
  /**
   * `version`: only sidecars on the version being viewed. `publication`:
   * sidecars on any published version.
   */
  scope: "version" | "publication";
  /** A sidecar whose `data` fails it is skipped. */
  schema: z.ZodType<T>;
  Component: LazyExoticComponent<ComponentType<SidecarProps<T>>>;
  /** `replace-body` only: the TOC's headings. Without them it shows none. */
  headings?: (data: T) => Heading[];
  /** `replace-body` only: the sidecar's name in the body selector. */
  optionLabel?: (data: T) => string;
}

/**
 * A handler of any `data` type. `SidecarHandler<unknown>` can't hold them,
 * because `Component` takes `T` as input.
 */
export type AnySidecarHandler = SidecarHandler<any>;

/** Ties `schema` to the component's `data` prop, so a mismatch fails typecheck. */
export function defineSidecarHandler<T>(
  handler: SidecarHandler<T>
): SidecarHandler<T> {
  return handler;
}
