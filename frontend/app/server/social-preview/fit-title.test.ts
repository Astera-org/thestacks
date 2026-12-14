import { describe, expect, it } from "vitest";
import {
  countLines,
  fitTitleSize,
  type MeasureText,
  type TitleFit
} from "./fit-title";

/** Every character is half the font size wide. */
const measure: MeasureText = (text, fontSize) => (text.length * fontSize) / 2;

const fit: TitleFit = {
  maxWidth: 100,
  maxLines: 2,
  largestSize: 20,
  smallestSize: 10,
  letterSpacingEm: 0
};

describe("countLines", () => {
  it("wraps greedily at spaces", () => {
    // At 20px a character is 10 wide, so 10 fit on a line.
    expect(countLines("aaaa bbbb", 20, fit, measure)).toBe(1);
    expect(countLines("aaaa bbbb cccc", 20, fit, measure)).toBe(2);
    expect(countLines("", 20, fit, measure)).toBe(0);
  });

  it("gives a word wider than the line a line of its own", () => {
    expect(countLines("a bbbbbbbbbbbbbbbbbbbb c", 20, fit, measure)).toBe(3);
  });

  it("counts letter spacing", () => {
    const spaced = { ...fit, letterSpacingEm: 0.5 };
    expect(countLines("aaaa bbbb", 20, spaced, measure)).toBe(2);
  });
});

describe("fitTitleSize", () => {
  it("keeps the largest size when the title fits", () => {
    expect(fitTitleSize("short", fit, measure)).toBe(20);
  });

  it("steps down by 2 until the title fits", () => {
    // 3 lines down to 16px; at 14px a line holds 14 characters, so 2 lines.
    expect(fitTitleSize("aaaa bbbb cccc dddd eeee", fit, measure)).toBe(14);
  });

  it("stops at the smallest size when nothing fits", () => {
    expect(fitTitleSize("word ".repeat(50), fit, measure)).toBe(10);
  });
});
