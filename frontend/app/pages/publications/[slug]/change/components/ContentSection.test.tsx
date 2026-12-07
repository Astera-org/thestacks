import { classifyResponse, RequestError } from "@/api/errors";
import { ImportStatusResponse } from "@/apiv1/imports";
import { SUBTITLE_TEXT_TOO_LONG_MESSAGE } from "@/lib/validators/publications/publish";
import { ImportedFieldV1 } from "@/types/v1";
import { makePublicationV1 } from "@test/publication";
import { queryResult } from "@test/queryResult";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import ContentSection from "./ContentSection";

// jsdom has no matchMedia, which the editor and renderer inside the section use.
beforeAll(() => {
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }))
  );
});

function renderWithSubtitle(
  subtitle: string,
  fieldErrors: { path: string[]; message: string }[] = []
) {
  render(
    <ContentSection
      collapsed={false}
      fieldErrors={fieldErrors}
      fullEditor={{ open: false }}
      hideBody
      importStatusResult={queryResult<ImportStatusResponse>(undefined)}
      publication={makePublicationV1({ subtitle, title: "Title" })}
      status={{ status: "saved", lastUpdated: null }}
      onCommit={vi.fn()}
      onFullEditorChange={vi.fn()}
      onReimport={vi.fn()}
      onSwitchDoc={vi.fn()}
      onToggleCollapse={vi.fn()}
    />
  );
  return screen.getByDisplayValue(subtitle, { exact: true });
}

describe("ContentSection subtitle", () => {
  it("does not allow typing past the 300-character database limit", () => {
    const input = renderWithSubtitle("Short subtitle");
    expect(input.getAttribute("maxLength")).toBe("300");
  });

  it("shows an error past 280 characters of text", () => {
    const input = renderWithSubtitle("a".repeat(281));
    expect(screen.getByText(SUBTITLE_TEXT_TOO_LONG_MESSAGE)).toBeDefined();
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByText("281 / 280")).toBeDefined();
  });

  it("does not count markdown toward the limit", () => {
    const input = renderWithSubtitle(`**${"a".repeat(280)}**`);
    expect(screen.queryByText(SUBTITLE_TEXT_TOO_LONG_MESSAGE)).toBeNull();
    expect(input.getAttribute("aria-invalid")).toBeNull();
  });

  it("drops a stale server length error once the subtitle is short enough", () => {
    renderWithSubtitle("Short again", [
      { path: ["subtitle"], message: SUBTITLE_TEXT_TOO_LONG_MESSAGE },
    ]);
    expect(screen.queryByText(SUBTITLE_TEXT_TOO_LONG_MESSAGE)).toBeNull();
  });
});

function renderWithEditedFields(
  editedFields: ImportedFieldV1[] | null,
  onReimport: (url: string) => Promise<void> = vi.fn()
) {
  return render(contentWithImport(editedFields, onReimport));
}

function contentWithImport(
  editedFields: ImportedFieldV1[] | null,
  onReimport: (url: string) => Promise<void>,
  importId = "i1"
) {
  return (
    <ContentSection
      collapsed={false}
      fieldErrors={[]}
      fullEditor={{ open: false }}
      hideBody
      importStatusResult={queryResult<ImportStatusResponse>(undefined)}
      publication={makePublicationV1({
        title: "Title",
        importDocument: {
          id: importId,
          format: "gdoc",
          url: "https://docs.google.com/document/d/abc/edit",
          syncDate: "2026-10-29T00:00:00.000Z",
          filename: "Field notes.gdoc",
          diagnostics: null,
          editedFields,
        },
      })}
      status={{ status: "saved", lastUpdated: null }}
      onCommit={vi.fn()}
      onFullEditorChange={vi.fn()}
      onReimport={onReimport}
      onSwitchDoc={vi.fn()}
      onToggleCollapse={vi.fn()}
    />
  );
}

describe("ContentSection imported doc", () => {
  it("shows the address to share with when a re-sync can't read the doc", async () => {
    const email = "importer@example.iam.gserviceaccount.com";
    renderWithEditedFields(
      [],
      vi.fn().mockRejectedValue(
        new RequestError(
          classifyResponse(403, {
            type: "application_error",
            errors: {
              source: {
                message: "The doc isn't shared with The Stacks.",
                resolutions: [
                  { type: "share", provider: "google", principal: email },
                ],
              },
            },
          }),
          {}
        )
      )
    );

    fireEvent.click(screen.getByRole("button", { name: "Sync" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("We couldn't sync your Google Doc");
    expect(within(alert).getByText(email)).toBeDefined();
    expect(screen.getByRole("button", { name: "Retry sync" })).toBeDefined();
  });

  // Re-sync from Figures or Switch doc can import the same URL successfully
  // without going through this section's button.
  it("drops a failed sync once another import of the same doc succeeds", async () => {
    const onReimport = vi.fn().mockRejectedValue(new Error("Boom"));
    const { rerender } = renderWithEditedFields([], onReimport);

    fireEvent.click(screen.getByRole("button", { name: "Sync" }));
    await screen.findByRole("alert");

    rerender(contentWithImport([], onReimport, "i2"));

    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Retry sync" })).toBeNull();
  });

  it("shows when the doc was imported, not synced", () => {
    renderWithEditedFields([]);
    expect(screen.getByText(/^imported /)).toBeDefined();
    expect(screen.queryByText(/synced/i)).toBeNull();
  });

  it.each([[[]], [null]])(
    "shows no banner when no field changed (%j)",
    (editedFields) => {
      renderWithEditedFields(editedFields);
      expect(screen.queryByText(/edited since the last sync/)).toBeNull();
    }
  );

  it.each<[ImportedFieldV1[], string]>([
    [
      ["title"],
      "1 field has been edited since the last sync — Title no longer matches the Google Doc. Syncing replaces it with the doc’s version.",
    ],
    [
      ["title", "abstract"],
      "2 fields have been edited since the last sync — Title and Abstract no longer match the Google Doc. Syncing replaces them with the doc’s version.",
    ],
    [
      ["title", "subtitle", "body"],
      "3 fields have been edited since the last sync — Title, Subtitle, and Body no longer match the Google Doc. Syncing replaces them with the doc’s version.",
    ],
  ])("names the changed fields %j", (editedFields, text) => {
    renderWithEditedFields(editedFields);
    const banner = screen.getByText(/edited since the last sync/).closest("p");
    expect(banner).not.toBeNull();
    expect(banner!.textContent).toBe(text);
    for (const field of editedFields) {
      const label = field[0].toUpperCase() + field.slice(1);
      expect(within(banner!).getByText(label).tagName).toBe("EM");
    }
  });
});
