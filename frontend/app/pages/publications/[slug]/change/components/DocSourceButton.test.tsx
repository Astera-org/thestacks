import { ImportFailure } from "@/api/errors";
import { ImportStatusResponse } from "@/apiv1/imports";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { LinkedGoogleDoc } from "../linked-google-doc";
import DocSourceButton from "./DocSourceButton";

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

function renderButton(
  onReimport: (url: string) => Promise<void>,
  {
    importDocument = DOC,
    onResyncError = vi.fn(),
    resyncError = null,
    uploadState,
  }: {
    importDocument?: LinkedGoogleDoc;
    onResyncError?: (failure: ImportFailure | null) => void;
    resyncError?: ImportFailure | null;
    uploadState?: ImportStatusResponse;
  } = {}
) {
  return render(
    <DocSourceButton
      commit={vi.fn()}
      fieldErrors={null}
      importDocument={importDocument}
      isLoading={false}
      resyncError={resyncError}
      uploadState={uploadState}
      onReimport={onReimport}
      onResyncError={onResyncError}
      onSwitch={vi.fn()}
    />
  );
}

describe("DocSourceButton", () => {
  it("re-syncs by re-importing the doc", async () => {
    let finish: () => void = () => {};
    const onReimport = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        })
    );
    renderButton(onReimport);

    fireEvent.click(screen.getByRole("button", { name: "Sync" }));

    expect(onReimport).toHaveBeenCalledWith(DOC.url);
    const busy = screen.getByRole<HTMLButtonElement>("button", {
      name: "Syncing…",
    });
    expect(busy.disabled).toBe(true);
    finish();
    await waitFor(() => screen.getByRole("button", { name: "Sync" }));
  });

  it("reports why a re-sync failed", async () => {
    const onResyncError = vi.fn();
    renderButton(vi.fn().mockRejectedValue(new Error("The doc is private.")), {
      onResyncError,
    });

    fireEvent.click(screen.getByRole("button", { name: "Sync" }));

    expect(onResyncError).toHaveBeenNthCalledWith(1, null);
    await waitFor(() =>
      expect(onResyncError).toHaveBeenLastCalledWith({
        message: "The doc is private.",
        serviceEmail: null,
      })
    );
  });

  it("offers a retry after a failed re-sync", () => {
    const onReimport = vi.fn().mockResolvedValue(undefined);
    renderButton(onReimport, {
      resyncError: { message: "The doc is private.", serviceEmail: null },
    });

    fireEvent.click(screen.getByRole("button", { name: "Retry sync" }));

    expect(onReimport).toHaveBeenCalledWith(DOC.url);
  });

  it("shows the import's media still copying as re-syncing", () => {
    renderButton(vi.fn(), {
      uploadState: {
        publicationId: "p1",
        versionId: "v1",
        settled: false,
        uploads: [],
      },
    });

    const button = screen.getByRole<HTMLButtonElement>("button", {
      name: "Syncing…",
    });
    expect(button.disabled).toBe(true);
  });

  it("can re-sync a doc inherited from an earlier version", () => {
    const onReimport = vi.fn().mockResolvedValue(undefined);
    renderButton(onReimport, {
      importDocument: { ...DOC, id: null, publicationVersionNumber: 1 },
    });

    fireEvent.click(screen.getByRole("button", { name: "Sync" }));

    expect(onReimport).toHaveBeenCalledWith(DOC.url);
  });
});
