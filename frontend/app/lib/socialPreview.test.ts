import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOCIAL_PREVIEW_SETTINGS,
  socialPreviewDraftPath,
  socialPreviewDraftSettings,
  socialPreviewFigures,
  socialPreviewImagePath,
  socialPreviewLabels,
  type SocialPreviewPublication
} from "./socialPreview";

const ORG = { slug: "acme", org_id: 1, name: "Acme Research" };

function publication(
  overrides: Partial<SocialPreviewPublication> = {}
): SocialPreviewPublication {
  return {
    slug: "a-pub",
    versions: [
      { id: 3, version_number: 2, created_at: "2025-02-01T00:00:00.000Z" },
      { id: 1, version_number: 1, created_at: "2025-01-01T00:00:00.000Z" }
    ],
    tags: ["Open science", "Resource"],
    orgs: [ORG],
    ...overrides
  };
}

describe("socialPreviewLabels", () => {
  it("defaults to the first type tag and the first organization", () => {
    expect(
      socialPreviewLabels(DEFAULT_SOCIAL_PREVIEW_SETTINGS, {
        tags: ["Genomics", "method", "Result"],
        orgs: [ORG, { slug: "other", org_id: 2, name: "Other Lab" }]
      })
    ).toEqual({ pubTypeText: "method", bylineText: "Acme Research" });
  });

  it("is empty without a type tag or an organization", () => {
    expect(
      socialPreviewLabels(DEFAULT_SOCIAL_PREVIEW_SETTINGS, {
        tags: ["Genomics"],
        orgs: []
      })
    ).toEqual({ pubTypeText: null, bylineText: null });
    expect(socialPreviewLabels(DEFAULT_SOCIAL_PREVIEW_SETTINGS, {})).toEqual({
      pubTypeText: null,
      bylineText: null
    });
  });

  it("prefers the stored settings", () => {
    expect(
      socialPreviewLabels(
        {
          ...DEFAULT_SOCIAL_PREVIEW_SETTINGS,
          previewPubTypeText: "Field notes",
          previewBylineText: "Ada Lovelace"
        },
        publication()
      )
    ).toEqual({ pubTypeText: "Field notes", bylineText: "Ada Lovelace" });
  });
});

describe("socialPreviewLabels with empty settings", () => {
  it("draws nothing for an empty string, instead of the default", () => {
    expect(
      socialPreviewLabels(
        {
          ...DEFAULT_SOCIAL_PREVIEW_SETTINGS,
          previewPubTypeText: "",
          previewBylineText: ""
        },
        publication()
      )
    ).toEqual({ pubTypeText: "", bylineText: "" });
  });
});

describe("socialPreviewImagePath", () => {
  it("is stable for the same inputs", () => {
    const path = socialPreviewImagePath(
      DEFAULT_SOCIAL_PREVIEW_SETTINGS,
      publication()
    );
    expect(path).toBe(
      socialPreviewImagePath(DEFAULT_SOCIAL_PREVIEW_SETTINGS, publication())
    );
    expect(path).toMatch(
      /^\/publications\/a-pub\/social-preview\.png\?v=[0-9a-z]+$/
    );
  });

  it("changes with the settings, a new version, and the defaults' sources", () => {
    const base = socialPreviewImagePath(
      DEFAULT_SOCIAL_PREVIEW_SETTINGS,
      publication()
    );
    for (const changed of [
      socialPreviewImagePath(
        { ...DEFAULT_SOCIAL_PREVIEW_SETTINGS, previewTitleText: "Shorter" },
        publication()
      ),
      socialPreviewImagePath(
        DEFAULT_SOCIAL_PREVIEW_SETTINGS,
        publication({
          versions: [
            {
              id: 4,
              version_number: 3,
              created_at: "2025-03-01T00:00:00.000Z"
            },
            ...(publication().versions ?? [])
          ]
        })
      ),
      socialPreviewImagePath(
        DEFAULT_SOCIAL_PREVIEW_SETTINGS,
        publication({ tags: ["Dataset"] })
      ),
      socialPreviewImagePath(
        DEFAULT_SOCIAL_PREVIEW_SETTINGS,
        publication({ orgs: [] })
      )
    ]) {
      expect(changed).not.toBe(base);
    }
  });

  it("ignores tags that aren't types", () => {
    expect(
      socialPreviewImagePath(
        DEFAULT_SOCIAL_PREVIEW_SETTINGS,
        publication({ tags: ["Resource", "Genomics"] })
      )
    ).toBe(
      socialPreviewImagePath(DEFAULT_SOCIAL_PREVIEW_SETTINGS, publication())
    );
  });
});

describe("socialPreviewFigures", () => {
  it("keeps only images the renderer draws", () => {
    const assets = [
      { kind: "image", mimeType: "image/png" },
      { kind: "image", mimeType: "image/JPEG" },
      { kind: "image", mimeType: "image/gif" },
      { kind: "image", mimeType: "image/svg+xml; charset=utf-8" },
      { kind: "image", mimeType: "image/webp" },
      { kind: "image", mimeType: "image/avif" },
      { kind: "video", mimeType: "video/mp4" },
      { kind: "file", mimeType: "image/png" }
    ] as const;

    expect(socialPreviewFigures(assets).map((a) => a.mimeType)).toEqual([
      "image/png",
      "image/JPEG",
      "image/gif",
      "image/svg+xml; charset=utf-8"
    ]);
  });
});

describe("socialPreviewDraftPath", () => {
  const settings = {
    previewPubTypeText: "",
    previewTitleText: "A title & more",
    previewBylineText: null,
    previewFigureUrl: "https://media.example/fig.png"
  };

  it("leaves defaults out and keeps hidden fields", () => {
    const path = socialPreviewDraftPath("a pub", settings);
    expect(path.startsWith("/publications/a%20pub/social-preview.png?")).toBe(
      true
    );
    const query = new URL(path, "https://x").searchParams;
    expect(query.has("preview")).toBe(true);
    expect(query.get("label")).toBe("");
    expect(query.has("byline")).toBe(false);
  });

  it("adds a revision only when there is one", () => {
    const query = (revision?: number) =>
      new URL(socialPreviewDraftPath("a-pub", settings, revision), "https://x")
        .searchParams;
    expect(query().has("rev")).toBe(false);
    expect(query(0).has("rev")).toBe(false);
    expect(query(2).get("rev")).toBe("2");
  });

  it("round-trips through socialPreviewDraftSettings", () => {
    const query = new URL(
      socialPreviewDraftPath("a-pub", settings),
      "https://x"
    ).searchParams;
    expect(socialPreviewDraftSettings(query)).toEqual({
      ...DEFAULT_SOCIAL_PREVIEW_SETTINGS,
      ...settings
    });
  });

  it("reads an empty title or figure as the default", () => {
    expect(
      socialPreviewDraftSettings(new URLSearchParams("preview&title=&figure="))
    ).toEqual(DEFAULT_SOCIAL_PREVIEW_SETTINGS);
  });
});
