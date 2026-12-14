import dmMonoLatin from "@fontsource/dm-mono/files/dm-mono-latin-400-normal.woff?inline";
import dmMonoLatinExt from "@fontsource/dm-mono/files/dm-mono-latin-ext-400-normal.woff?inline";
import dmSansLatin from "@fontsource/dm-sans/files/dm-sans-latin-600-normal.woff?inline";
import dmSansLatinExt from "@fontsource/dm-sans/files/dm-sans-latin-ext-600-normal.woff?inline";
import newsreaderLatin from "@fontsource/newsreader/files/newsreader-latin-400-normal.woff?inline";
import newsreaderLatinExt from "@fontsource/newsreader/files/newsreader-latin-ext-400-normal.woff?inline";
import notoSansMath from "@fontsource/noto-sans-math/files/noto-sans-math-latin-400-normal.woff?inline";
import stixTwoTextGreek from "@fontsource/stix-two-text/files/stix-two-text-greek-400-normal.woff?inline";
import opentype from "opentype.js";

// The site loads these from Google Fonts, which the renderer can't use: satori
// needs the bytes, and can't read WOFF2. These are the same fonts from
// Fontsource, inlined into the server bundle so the serverless function has
// them without tracing asset files.
//
// Fontsource splits each font into subsets by script. satori keeps one font
// per family name and weight, so each subset gets a name of its own, and a
// slot lists them in fallback order: satori then draws each character with
// the first font in the list that has it.

const GREEK_FALLBACK = "STIX Two Text Greek";
const MATH_FALLBACK = "Noto Sans Math";

/** Each slot's fonts, in fallback order, as its CSS `fontFamily`. */
export const TITLE_FONTS = [
  "Newsreader",
  "Newsreader Latin Ext",
  GREEK_FALLBACK,
  MATH_FALLBACK
];
export const BYLINE_FONTS = [
  "DM Sans",
  "DM Sans Latin Ext",
  GREEK_FALLBACK,
  MATH_FALLBACK
];
export const LABEL_FONTS = [
  "DM Mono",
  "DM Mono Latin Ext",
  GREEK_FALLBACK,
  MATH_FALLBACK
];

const FONT_FILES = [
  { name: "Newsreader", weight: 400, dataUrl: newsreaderLatin },
  { name: "Newsreader Latin Ext", weight: 400, dataUrl: newsreaderLatinExt },
  { name: "DM Sans", weight: 600, dataUrl: dmSansLatin },
  { name: "DM Sans Latin Ext", weight: 600, dataUrl: dmSansLatinExt },
  { name: "DM Mono", weight: 400, dataUrl: dmMonoLatin },
  { name: "DM Mono Latin Ext", weight: 400, dataUrl: dmMonoLatinExt },
  { name: GREEK_FALLBACK, weight: 400, dataUrl: stixTwoTextGreek },
  { name: MATH_FALLBACK, weight: 400, dataUrl: notoSansMath }
] as const;

export type PreviewFont = {
  name: string;
  weight: 400 | 600;
  style: "normal";
  data: ArrayBuffer;
};

let fonts: PreviewFont[] | undefined;
let titleFonts: opentype.Font[] | undefined;

/** Every font the preview draws with, in fallback order per family. */
export function previewFonts(): PreviewFont[] {
  fonts ??= FONT_FILES.map(({ name, weight, dataUrl }) => ({
    name,
    weight,
    style: "normal" as const,
    data: dataUrlBytes(dataUrl)
  }));
  return fonts;
}

/** The title fonts parsed for measuring, in the same fallback order. */
export function titleFontsForMeasuring(): opentype.Font[] {
  titleFonts ??= TITLE_FONTS.flatMap((name) =>
    previewFonts()
      .filter((font) => font.name === name)
      .map((font) => opentype.parse(font.data))
  );
  return titleFonts;
}

function dataUrlBytes(dataUrl: string): ArrayBuffer {
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength
  ) as ArrayBuffer;
}
