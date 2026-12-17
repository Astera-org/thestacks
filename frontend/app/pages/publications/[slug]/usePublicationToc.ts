import type { PublicationMdast } from "@/apiv1/mdast";
import { useActiveHeading } from "@/hooks/useActiveHeading";
import { extractHeadings } from "@/lib/markdown";
import { headingsFromMdast } from "@/lib/mystmd/headings";
import type { Heading } from "@/types";
import { useMemo } from "react";

/**
 * The ToC's headings: a body-replacing sidecar's (`bodyHeadings`) when one
 * is shown, else a MyST publication's from its AST, else the body's.
 */
export function usePublicationToc(
  body: string | undefined,
  mdast?: PublicationMdast | null,
  bodyHeadings?: Heading[] | null
) {
  const headings = useMemo(
    () =>
      bodyHeadings ??
      (mdast
        ? headingsFromMdast(mdast.tree)
        : [
            // TODO: Make the heading above the abstract an org-level setting.
            {
              id: "purpose",
              text: "Purpose",
              depth: 1,
              hasChildren: false
            },
            ...extractHeadings(body || "")
          ]),
    [body, mdast, bodyHeadings]
  );

  const activeHeadingId = useActiveHeading(headings);

  return { headings, activeHeadingId };
}
