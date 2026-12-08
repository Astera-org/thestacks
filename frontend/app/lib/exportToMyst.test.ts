import type { Publication } from "@/types";
import { describe, expect, it } from "vitest";
import { publicationToMyst } from "./exportToMyst";

function exportBody(body: string): string {
  return publicationToMyst({
    title: "Title",
    abstract: "Abstract",
    body
  } as Publication);
}

describe("publicationToMyst", () => {
  describe("callouts", () => {
    it("exports a primary callout without :kind:", () => {
      const myst = exportBody(":::div{.info-box}\nText.\n:::");
      expect(myst).toMatch(/:::callout\n/);
      expect(myst).not.toContain(":kind:");
      expect(myst).not.toContain("info-box");
    });

    it("exports a secondary callout as :kind: secondary", () => {
      const myst = exportBody(
        ":::div{.info-box .callout-secondary}\nText.\n:::"
      );
      expect(myst).toMatch(/:::callout\s+:kind: secondary\n/);
      expect(myst).not.toContain("callout-secondary");
      expect(myst).toContain("Text.");
    });

    it("exports a tertiary callout as :kind: tertiary", () => {
      const myst = exportBody(
        ":::div{.info-box .callout-tertiary}\nText.\n:::"
      );
      expect(myst).toMatch(/:::callout\s+:kind: tertiary\n/);
      expect(myst).not.toContain("callout-tertiary");
      expect(myst).toContain("Text.");
    });
  });
});
