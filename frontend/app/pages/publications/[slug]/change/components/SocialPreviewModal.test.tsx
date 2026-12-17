import { classifyResponse, RequestError } from "@/api/errors";
import {
  getSocialPreviewById,
  putSocialPreviewById,
  type SocialPreviewV1,
} from "@/apiv1/publications";
import type { PublicationV1 } from "@/types/v1";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SocialPreviewModal from "./SocialPreviewModal";

vi.mock("@/apiv1/publications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/apiv1/publications")>()),
  getSocialPreviewById: vi.fn(),
  putSocialPreviewById: vi.fn(),
}));

const FIGURE = "https://media.example/fig.png";

const SAVED: SocialPreviewV1 = {
  type: "org.thestacks.default/v1",
  previewPubTypeText: null,
  previewTitleText: null,
  previewBylineText: null,
  previewFigureUrl: null,
  links: [],
};

const PUBLICATION = {
  id: "pub-1",
  slug: "ravens",
  title: "Ravens",
  state: "PUBLISHED",
  tags: ["Genomics", "Result"],
  orgs: [{ orgId: "o1", slug: "acme", name: "Acme Research", avatar: null }],
  mediaAssets: [
    { id: "a", kind: "image", mimeType: "image/png", publicUrl: FIGURE },
    {
      id: "b",
      kind: "image",
      mimeType: "image/webp",
      publicUrl: "https://media.example/fig.webp",
    },
  ],
} as unknown as PublicationV1;

const onSaved = vi.fn();

function Harness({ isReleased = true }: { isReleased?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      <SocialPreviewModal
        isReleased={isReleased}
        open={open}
        publication={PUBLICATION}
        onClose={() => setOpen(false)}
        onSaved={onSaved}
      />
    </>
  );
}

async function renderModal(
  saved: Partial<SocialPreviewV1> = {},
  isReleased = true
) {
  vi.mocked(getSocialPreviewById).mockResolvedValue({ ...SAVED, ...saved });
  render(<Harness isReleased={isReleased} />);
  return screen.findByLabelText("Title");
}

const saveButton = () => screen.getByRole("button", { name: "Save" });

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SocialPreviewModal", () => {
  it("shows the defaults as placeholders", async () => {
    const title = await renderModal();

    expect(screen.getByLabelText("Label").getAttribute("placeholder")).toBe(
      "Result (from your tags)"
    );
    expect(title.getAttribute("placeholder")).toBe("The released title");
    expect(screen.getByLabelText("Byline").getAttribute("placeholder")).toBe(
      "Acme Research (your organization)"
    );
    expect(getSocialPreviewById).toHaveBeenCalledWith("pub-1");
  });

  it("offers only figures the image can draw", async () => {
    await renderModal();

    expect(
      screen.getByRole<HTMLInputElement>("radio", { name: "No figure" }).checked
    ).toBe(true);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("warns that saving changes a live pub", async () => {
    await renderModal();
    expect(screen.getByText(/This pub is live/)).toBeTruthy();
  });

  it("has no warning before the first release", async () => {
    await renderModal({}, false);
    expect(screen.queryByText(/This pub is live/)).toBeNull();
  });

  it("is unchanged until a field changes", async () => {
    await renderModal();
    expect(
      (saveButton() as HTMLButtonElement | HTMLInputElement).disabled
    ).toBe(true);
  });

  it("saves the edited settings and closes", async () => {
    vi.mocked(putSocialPreviewById).mockImplementation(async (_id, body) => ({
      ...SAVED,
      ...body,
      type: SAVED.type,
    }));
    const title = await renderModal();

    fireEvent.change(title, { target: { value: "  Ravens remember  " } });
    fireEvent.click(screen.getByRole("radio", { name: "Image 1" }));
    fireEvent.click(saveButton());

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(putSocialPreviewById).toHaveBeenCalledWith("pub-1", {
      previewPubTypeText: null,
      previewTitleText: "Ravens remember",
      previewBylineText: null,
      previewFigureUrl: FIGURE,
    });
    expect(onSaved).toHaveBeenCalledWith(
      expect.objectContaining({ previewTitleText: "Ravens remember" })
    );
  });

  it("sends an empty string for a hidden label or byline", async () => {
    vi.mocked(putSocialPreviewById).mockResolvedValue(SAVED);
    await renderModal({ previewBylineText: "Someone" });

    fireEvent.click(screen.getByRole("checkbox", { name: "Hide label" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Hide byline" }));
    expect(screen.getByLabelText<HTMLInputElement>("Label").disabled).toBe(
      true
    );
    fireEvent.click(saveButton());

    await waitFor(() => expect(putSocialPreviewById).toHaveBeenCalled());
    expect(vi.mocked(putSocialPreviewById).mock.calls[0][1]).toMatchObject({
      previewPubTypeText: "",
      previewBylineText: "",
    });
  });

  it("refuses text over Raven's limits", async () => {
    const title = await renderModal();

    fireEvent.change(title, { target: { value: "x".repeat(256) } });

    expect(screen.getByText("At most 255 characters")).toBeTruthy();
    expect(
      (saveButton() as HTMLButtonElement | HTMLInputElement).disabled
    ).toBe(true);
  });

  it("drops unsaved edits on cancel", async () => {
    const title = await renderModal({ previewTitleText: "Saved title" });

    fireEvent.change(title, { target: { value: "Unsaved" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(putSocialPreviewById).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Open" }));
    expect(
      (await screen.findByLabelText<HTMLInputElement>("Title")).value
    ).toBe("Saved title");
  });

  it("stays open and shows Raven's error by its field", async () => {
    vi.mocked(putSocialPreviewById).mockRejectedValue(
      new RequestError(
        classifyResponse(422, {
          type: "validation_error",
          errors: [{ path: ["previewTitleText"], message: "Too fancy" }],
        }),
        {}
      )
    );
    const title = await renderModal();

    fireEvent.change(title, { target: { value: "Fancy" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("Too fancy")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("stays open and shows any other error", async () => {
    vi.mocked(putSocialPreviewById).mockRejectedValue(
      new Error("Server unavailable")
    );
    const title = await renderModal();

    fireEvent.change(title, { target: { value: "New" } });
    fireEvent.click(saveButton());

    expect(await screen.findByText("Server unavailable")).toBeTruthy();
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
