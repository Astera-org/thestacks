import {
  getSocialPreviewById,
  type SocialPreviewV1,
} from "@/apiv1/publications";
import type { SaveStatus } from "@/hooks/use-edit-publication/types";
import type { PublicationV1 } from "@/types/v1";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SocialPreviewRow from "./SocialPreviewRow";

vi.mock("@/apiv1/publications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/apiv1/publications")>()),
  getSocialPreviewById: vi.fn(),
}));

const SAVED: SocialPreviewV1 = {
  type: "org.thestacks.default/v1",
  previewPubTypeText: null,
  previewTitleText: null,
  previewBylineText: null,
  previewFigureUrl: null,
  links: [],
};

function publication(tags: string[]): PublicationV1 {
  return {
    id: "pub-1",
    slug: "ravens",
    title: "Ravens",
    state: "PUBLISHED",
    tags,
    orgs: [{ orgId: "o1", slug: "acme", name: "Acme Research", avatar: null }],
    mediaAssets: [],
  } as unknown as PublicationV1;
}

function row(tags: string[], saveStatus: SaveStatus) {
  return (
    <SocialPreviewRow
      isReleased
      publication={publication(tags)}
      saveStatus={saveStatus}
    />
  );
}

const thumbnailRevision = async () => {
  const img = await screen.findByAltText<HTMLImageElement>(
    "How the pub looks when shared now"
  );
  return new URL(img.src).searchParams.get("rev");
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getSocialPreviewById).mockResolvedValue(SAVED);
});

describe("SocialPreviewRow", () => {
  it("draws the thumbnail again once a new type tag is saved", async () => {
    const { rerender } = render(row(["Method"], "loaded"));
    expect(await thumbnailRevision()).toBeNull();

    // Still being saved: the server would draw the old tag.
    rerender(row(["Dataset"], "saving"));
    expect(await thumbnailRevision()).toBeNull();

    rerender(row(["Dataset"], "saved"));
    expect(await thumbnailRevision()).toBe("1");
  });

  it("keeps the thumbnail when other details are saved", async () => {
    const { rerender } = render(row(["Method", "Genomics"], "loaded"));
    rerender(row(["Method", "Genomics", "Birds"], "saved"));
    expect(await thumbnailRevision()).toBeNull();
  });
});
