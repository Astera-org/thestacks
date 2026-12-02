import { extractHeadings, markdownToAnchorSafeHtmlSync } from "@/lib/markdown";
import type { Publication } from "@/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { TableOfContents } from "./TableOfContents";

const publication = {
  slug: "how-ravens-plan-ahead",
  title: "How ravens plan ahead",
  created_at: "2026-01-15T00:00:00.000Z",
  publisher: null,
  doi: null,
  version_doi: null,
  version_number: 1,
  versions: [],
  contributors: [],
  references: [],
  pdf_url: null
} as unknown as Publication;

/** The heading's entry, in the mobile sheet (jsdom's viewport is narrow). */
function renderEntry(
  heading: string,
  source = `# ${heading}`
): HTMLAnchorElement {
  const headings = extractHeadings(`${source}\n\nBody text.`);
  const router = createMemoryRouter([
    {
      path: "/",
      element: (
        <TableOfContents
          publication={publication}
          headings={headings}
          numComments={0}
          hasContributors={false}
          hasReferences={false}
          hasFeedbackForm={false}
          hasSocial={false}
          setIsReferencesOpen={() => {}}
          setIsCommentsOpen={() => {}}
          setIsFeedbackFormOpen={() => {}}
          setIsSocialOpen={() => {}}
          showExport={false}
        />
      )
    }
  ]);
  render(<RouterProvider router={router} />);
  fireEvent.click(screen.getByRole("button", { name: "Table of Contents" }));

  const link = screen
    .getByRole("dialog")
    .querySelector<HTMLAnchorElement>(`a[href="#${headings[0].id}"]`);
  if (!link) throw new Error(`No table of contents entry for "${heading}"`);
  return link;
}

describe("TableOfContents headings", () => {
  it("renders a plain heading as before", () => {
    expect(renderEntry("Methods").innerHTML).toBe(
      `<div>${markdownToAnchorSafeHtmlSync("Methods")}</div>`
    );
  });

  it.each(["1. Introduction", "1.1 Results"])(
    "keeps the number of %s",
    (heading) => {
      expect(renderEntry(heading).textContent).toBe(heading);
    }
  );

  it("keeps a trailing hash", () => {
    // A setext heading keeps it in its text; an ATX one's would close it.
    expect(renderEntry("Phase #", "Phase #\n===").textContent).toBe("Phase #");
  });

  it("keeps emphasis and strong", () => {
    const link = renderEntry(
      "Brief background on *C. reinhardtii* and **C. smithii**"
    );

    expect(link.textContent).toBe(
      "Brief background on C. reinhardtii and C. smithii"
    );
    expect(link.querySelector("em")?.textContent).toBe("C. reinhardtii");
    expect(link.querySelector("strong")?.textContent).toBe("C. smithii");
  });

  it("renders inline math with KaTeX, not as TeX", () => {
    const link = renderEntry("Stress tensor $S_{ij}$");

    const math = link.querySelector(".katex");
    expect(math).not.toBeNull();
    expect(math?.querySelector(".msupsub")).not.toBeNull();
    expect(link.querySelector(".katex-error")).toBeNull();
    // The TeX remains only in the MathML annotation.
    expect(link.querySelector(".katex-html")?.textContent).not.toContain("_");
    expect(link.textContent).not.toContain("$");
  });

  it("leaves accidental dollar pairs as text, as the body does", () => {
    const link = renderEntry("Costs from $20k to $200k");

    expect(link.querySelector(".katex")).toBeNull();
    expect(link.textContent).toBe("Costs from $20k to $200k");
  });
});
