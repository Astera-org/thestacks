import type { PublicationV1 } from "@/types/v1";

/**
 * A complete draft publication, shaped like the v1 API's response. Pass only
 * the fields a test cares about.
 */
export function makePublicationV1(
  overrides: Partial<PublicationV1> = {}
): PublicationV1 {
  return {
    id: "1",
    slug: "my-pub",
    title: "Original Title",
    subtitle: null,
    abstract: "Abstract",
    doi: null,
    versionDoi: null,
    body: "Body",
    versionDesc: null,
    versionNumber: 1,
    state: "DRAFT",
    versionState: "DRAFT",
    license: "CC BY",
    createdAt: "2024-01-01T00:00:00.000Z",
    contributors: [],
    references: [],
    pdfUrl: null,
    publisher: "The Stacks",
    feedbackFormEmbedSrc: null,
    socialPostsCount: null,
    socialPostsEmbedSrc: null,
    linkedAssets: [],
    orgs: [],
    tags: [],
    subjects: [],
    versions: [],
    mediaAssets: [],
    stats: {
      sections: 1,
      audio: 2,
      images: 3,
      videos: 4,
      iframes: 5,
      tables: 6,
      citations: 7
    },
    ...overrides
  };
}
