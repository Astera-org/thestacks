import type { ResolvedSidecar } from "@/components/sidecars/handler";
import { resolveSidecarsForVersion } from "@/components/sidecars/resolveSidecars";
import { useEffect, useState } from "react";

const NO_SIDECARS: readonly ResolvedSidecar[] = [];

/**
 * The version's sidecars, fetched in the browser after the first render, so
 * the server renders only the original. None for a draft, and none after a
 * version change until that version's arrive.
 */
export function usePublicationSidecars(
  publicationUlid: string | undefined,
  versionNumber: number | undefined
): readonly ResolvedSidecar[] {
  const [state, setState] = useState({
    publicationUlid,
    versionNumber,
    sidecars: NO_SIDECARS
  });
  if (
    state.publicationUlid !== publicationUlid ||
    state.versionNumber !== versionNumber
  ) {
    setState({ publicationUlid, versionNumber, sidecars: NO_SIDECARS });
  }

  useEffect(() => {
    if (!publicationUlid || versionNumber === undefined) return;
    const controller = new AbortController();
    resolveSidecarsForVersion({
      publicationId: publicationUlid,
      versionNumber,
      signal: controller.signal
    })
      .then((sidecars) => {
        if (controller.signal.aborted) return;
        // The next version can commit before this effect's cleanup aborts.
        setState((current) =>
          current.publicationUlid === publicationUlid &&
          current.versionNumber === versionNumber
            ? { ...current, sidecars }
            : current
        );
      })
      .catch((error: unknown) => {
        // Left this version, or unmounted.
        if (controller.signal.aborted) return;
        console.error("Failed to load the publication's sidecars", error);
      });
    return () => controller.abort();
  }, [publicationUlid, versionNumber]);

  return state.sidecars;
}
