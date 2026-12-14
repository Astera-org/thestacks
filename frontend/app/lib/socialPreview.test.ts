import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOCIAL_PREVIEW_SETTINGS,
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
