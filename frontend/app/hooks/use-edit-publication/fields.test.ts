import { ContributorV1 } from "@/types/v1";
import { describe, expect, it } from "vitest";
import { FIELD_NAMES, FIELDS, SECTION_FIELDS, toRequestBody } from "./fields";

describe("SECTION_FIELDS", () => {
  it("assigns every editable field to exactly one section", () => {
    const assigned = Object.values(SECTION_FIELDS).flat();
    expect([...assigned].sort()).toEqual([...FIELD_NAMES].sort());
  });
});

describe("FIELDS", () => {
  it("accepts contributors with no priority, as the v1 response allows", () => {
    const result = FIELDS.contributors.schema.safeParse([
      { userId: "u1", priority: null, roles: ["Writing"] },
    ]);

    expect(result.success).toBe(true);
  });
});

function contributor(overrides: Partial<ContributorV1> = {}): ContributorV1 {
  return {
    userId: "u1",
    roles: ["Writing"],
    firstName: "Ada",
    lastName: "Lovelace",
    username: "adalovelace",
    avatar: null,
    inByline: true,
    priority: 1,
    affiliations: [],
    orcid: overrides.orcid ?? null,
    ...overrides,
  };
}

describe("toRequestBody", () => {
  it("sends only the request's contributor fields, with affiliations as org ids", () => {
    const body = toRequestBody([
      [
        "contributors",
        {
          value: [
            contributor({
              affiliations: [
                {
                  orgId: "o1",
                  name: "Org 1",
                  slug: "org-1",
                  rorId: null,
                  avatar: null,
                },
                {
                  orgId: "o2",
                  name: "Org 2",
                  slug: "org-2",
                  rorId: null,
                  avatar: null,
                },
              ],
            }),
            contributor({
              userId: "u2",
              roles: ["Editing"],
              inByline: false,
              priority: null,
            }),
          ],
        },
      ],
    ]);

    expect(body.contributors).toEqual([
      {
        userId: "u1",
        roles: ["Writing"],
        inByline: true,
        affiliations: ["o1", "o2"],
      },
      { userId: "u2", roles: ["Editing"], inByline: false, affiliations: [] },
    ]);
  });

  it("sends a contributor's null inByline as false", () => {
    const body = toRequestBody([
      [
        "contributors",
        { value: [contributor({ inByline: null, priority: null })] },
      ],
    ]);

    expect(body.contributors).toEqual([
      expect.objectContaining({ userId: "u1", inByline: false }),
    ]);
  });

  it("sends orgs by id only", () => {
    const body = toRequestBody([
      [
        "orgs",
        {
          value: [
            {
              orgId: "o1",
              slug: "org-1",
              name: "Org 1",
              avatar: null,
              priority: 1,
            },
          ],
        },
      ],
    ]);

    expect(body.orgs).toEqual([{ orgId: "o1" }]);
  });

  it("sends a cleared linked doc as null", () => {
    expect(toRequestBody([["importDocument", { value: null }]])).toEqual({
      importDocument: null,
    });
  });

  it("leaves out a linked asset's null name, so the request's default applies", () => {
    const body = toRequestBody([
      [
        "linkedAssets",
        {
          value: [
            { type: "Code", url: "https://example.com/code", name: null },
            { type: "Data", url: "https://example.com/data", name: "Dataset" },
          ],
        },
      ],
    ]);

    expect(body.linkedAssets).toEqual([
      { type: "Code", url: "https://example.com/code" },
      { type: "Data", url: "https://example.com/data", name: "Dataset" },
    ]);
  });

  it("sends other fields as-is", () => {
    expect(toRequestBody([["title", { value: "A title" }]])).toEqual({
      title: "A title",
    });
  });
});
