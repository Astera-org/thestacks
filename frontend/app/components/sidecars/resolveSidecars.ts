import { getSidecar, listPublicationSidecars } from "@/apiv1/sidecars";
import type {
  AnySidecarHandler,
  ResolvedSidecar
} from "@/components/sidecars/handler";
import { findHandler, sidecarHandlers } from "@/components/sidecars/registry";
import type { PublicationSidecarSummaryV1 } from "@/types/v1";

/**
 * The most sidecars the listing returns in one page; Raven clamps `perPage`
 * to it (`getPagination`). Sidecars past the first page are not shown.
 */
const SIDECARS_PER_PAGE = 100;

/**
 * `promise`, or a rejection with `signal`'s reason as soon as it aborts, for
 * work such as a schema refinement that doesn't take the signal itself.
 */
function rejectWhenAborted<T>(
  promise: Promise<T>,
  signal: AbortSignal | undefined
): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
    if (signal.aborted) onAbort();
    // Always handled, so a refinement that throws after the abort isn't
    // reported as an unhandled rejection.
    promise
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", onAbort));
  });
}

interface ResolveSidecarsOptions {
  /** The publication's ULID. */
  publicationId: string;
  /** The version being viewed, for handlers scoped to one version. */
  versionNumber: number;
  handlers?: readonly AnySidecarHandler[];
  signal?: AbortSignal;
}

/**
 * The publication's sidecars that a handler renders, with their `data`
 * validated. A sidecar that can't be fetched or fails its handler's schema is
 * logged and left out; if the listing fails there are none. Browser only, as
 * it uses the browser's `apiClient`; rejects with the abort error if `signal`
 * aborts.
 */
export async function resolveSidecarsForVersion({
  publicationId,
  versionNumber,
  handlers = sidecarHandlers,
  signal
}: ResolveSidecarsOptions): Promise<ResolvedSidecar[]> {
  signal?.throwIfAborted();
  // Nothing could render, so don't ask.
  if (handlers.length === 0) return [];

  /** The handler that renders `sidecar` on the version being viewed. */
  const handlerFor = (sidecar: PublicationSidecarSummaryV1) => {
    const handler = findHandler(sidecar.type, handlers);
    if (
      handler?.scope === "version" &&
      sidecar.versionNumber !== versionNumber
    ) {
      return undefined;
    }
    return handler;
  };

  const loadSidecar = async (
    summary: PublicationSidecarSummaryV1
  ): Promise<ResolvedSidecar | null> => {
    const handler = handlerFor(summary);
    if (!handler) return null;
    const sidecar = await getSidecar(publicationId, summary.id, { signal });
    if (!sidecar) {
      console.error(`Sidecar ${summary.id} came back empty`);
      return null;
    }
    if (sidecar.id !== summary.id) {
      console.error(`Sidecar ${summary.id} came back as ${sidecar.id}`);
      return null;
    }
    // It may have changed type or version since it was listed.
    if (handlerFor(sidecar) !== handler) return null;
    const parsed = await handler.schema.safeParseAsync(sidecar.data);
    if (!parsed.success) {
      console.error(
        `Sidecar ${sidecar.id} does not match the ${handler.type} handler's schema`,
        parsed.error
      );
      return null;
    }
    return { ...sidecar, data: parsed.data, handler };
  };

  const listing = await listPublicationSidecars(publicationId, {
    query: { perPage: SIDECARS_PER_PAGE },
    signal
  }).catch((error: unknown) => {
    signal?.throwIfAborted();
    console.error("Failed to list the publication's sidecars", error);
    return null;
  });
  signal?.throwIfAborted();
  if (listing === null) return [];
  // The body isn't validated, so `items` may not be an array.
  if (!Array.isArray(listing?.items)) {
    console.error("The publication's sidecar listing came back empty");
    return [];
  }

  const resolved = await rejectWhenAborted(
    Promise.all(
      listing.items.map((summary) =>
        loadSidecar(summary).catch((error: unknown) => {
          signal?.throwIfAborted();
          // Otherwise, an unvalidated entry may not be an object, and reading
          // its id must not reject the batch.
          console.error(`Failed to load sidecar ${summary?.id}`, error);
          return null;
        })
      )
    ),
    signal
  );
  return resolved.filter((sidecar) => sidecar !== null);
}

/**
 * The `replace-body` sidecar whose id is `body`, the `?body=` search param, to
 * show in place of the body. Anything else gives `null`: the original body.
 */
export function selectBodySidecar(
  sidecars: readonly ResolvedSidecar[],
  body: string | null
): ResolvedSidecar | null {
  if (!body) return null;
  return (
    sidecars.find(
      (sidecar) =>
        sidecar.handler.slot === "replace-body" && sidecar.id === body
    ) ?? null
  );
}
