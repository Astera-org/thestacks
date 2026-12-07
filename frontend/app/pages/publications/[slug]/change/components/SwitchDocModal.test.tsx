import { classifyResponse, RequestError } from "@/api/errors";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LinkedGoogleDoc } from "../linked-google-doc";
import SwitchDocModal from "./SwitchDocModal";

const DOC: LinkedGoogleDoc = {
  id: "i1",
  url: "https://docs.google.com/document/d/abc/edit",
  format: "gdoc",
  filename: "Field notes",
  diagnostics: null,
  editedFields: null,
  syncDate: "2026-10-29T00:00:00.000Z",
  publicationVersionNumber: 0,
};
const NEW_URL = "https://docs.google.com/document/d/new/edit";

function renderModal(onReimport: (url: string) => Promise<void>) {
  const onClose = vi.fn();
  render(
    <SwitchDocModal
      importDocument={DOC}
      open
      onClose={onClose}
      onCommit={vi.fn()}
      onReimport={onReimport}
    />
  );
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: ` ${NEW_URL} ` },
  });
  fireEvent.click(screen.getByRole("button", { name: "Switch doc" }));
  return { onClose };
}

describe("SwitchDocModal", () => {
  it("imports the new doc into the draft, then closes", async () => {
    const onReimport = vi.fn().mockResolvedValue(undefined);
    const { onClose } = renderModal(onReimport);

    expect(onReimport).toHaveBeenCalledWith(NEW_URL);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("stays open to say why the import failed", async () => {
    const { onClose } = renderModal(
      vi.fn().mockRejectedValue(new Error("The doc is private."))
    );

    expect(await screen.findByText("The doc is private.")).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("shows the address to share with when the doc isn't shared with us", async () => {
    const email = "importer@example.iam.gserviceaccount.com";
    renderModal(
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

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("We couldn't import that Google Doc");
    expect(screen.getByText(email)).toBeTruthy();

    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "https://docs.google.com/document/d/other/edit" },
    });
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
