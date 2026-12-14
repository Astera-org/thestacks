import type opentype from "opentype.js";

export type TitleFit = {
  /** In design units (1200×630). */
  maxWidth: number;
  maxLines: number;
  largestSize: number;
  smallestSize: number;
  /** Letter spacing as a fraction of the font size. */
  letterSpacingEm: number;
};

export type MeasureText = (text: string, fontSize: number) => number;

const SIZE_STEP = 2;

/**
 * Picks the largest font size, stepping down by 2, at which `title` wraps to
 * at most `maxLines`. A title that doesn't fit even at the smallest size gets
 * the smallest size, and the renderer cuts it off with an ellipsis.
 */
export function fitTitleSize(
  title: string,
  fit: TitleFit,
  measure: MeasureText
): number {
  for (let size = fit.largestSize; size > fit.smallestSize; size -= SIZE_STEP) {
    if (countLines(title, size, fit, measure) <= fit.maxLines) return size;
  }
  return fit.smallestSize;
}

/** Greedy word wrap, as the renderer wraps: a word wider than a line gets a line of its own. */
export function countLines(
  text: string,
  fontSize: number,
  fit: Pick<TitleFit, "maxWidth" | "letterSpacingEm">,
  measure: MeasureText
): number {
  const words = text.split(/\s+/).filter((word) => word !== "");
  const width = (s: string) =>
    measure(s, fontSize) + s.length * fit.letterSpacingEm * fontSize;

  let lines = 0;
  let line = "";
  for (const word of words) {
    const candidate = line === "" ? word : `${line} ${word}`;
    if (line !== "" && width(candidate) > fit.maxWidth) {
      lines += 1;
      line = word;
    } else {
      line = candidate;
    }
  }
  return line === "" ? lines : lines + 1;
}

/**
 * Measures with the first font that has each character, as the renderer falls
 * back between fonts. Kerning is left out, which overestimates slightly, so
 * a title is never judged to fit when it doesn't.
 */
export function measureWithFonts(fonts: opentype.Font[]): MeasureText {
  return (text, fontSize) => {
    let width = 0;
    for (const char of text) {
      const font =
        fonts.find((f) => f.charToGlyph(char).index !== 0) ?? fonts[0];
      if (!font) continue;
      const advance = font.charToGlyph(char).advanceWidth ?? 0;
      width += (advance * fontSize) / font.unitsPerEm;
    }
    return width;
  };
}
