import { describe, expect, it } from "vitest";
import {
  BYLINE_FONTS,
  LABEL_FONTS,
  previewFonts,
  TITLE_FONTS,
  titleFontsForMeasuring
} from "./fonts.server";

// Latin, Latin Extended (Polish, Czech), Greek, and math symbols
const CHARACTERS = [..."Aé Łř αβΩΛΔ \u2206∑≤∞→"].filter((char) => char !== " ");

describe("preview fonts", () => {
  it("names each font file once, as satori keeps one per name and weight", () => {
    const names = previewFonts().map((font) => font.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it("registers every font a slot falls back to", () => {
    const names = new Set(previewFonts().map((font) => font.name));
    for (const name of [...TITLE_FONTS, ...BYLINE_FONTS, ...LABEL_FONTS]) {
      expect(names).toContain(name);
    }
  });

  it("measures titles with a font that has each character", () => {
    const fonts = titleFontsForMeasuring();
    for (const char of CHARACTERS) {
      expect(
        fonts.some((font) => font.charToGlyph(char).index !== 0),
        char
      ).toBe(true);
    }
  });
});
