import { SOCIAL_PREVIEW_WIDTH } from "@/lib/socialPreview";
import { Resvg } from "@resvg/resvg-js";
import type { CSSProperties } from "react";
import satori from "satori";
import figureBackground from "./assets/background-figure.png?inline";
import background from "./assets/background.png?inline";
import { fitTitleSize, measureWithFonts, type TitleFit } from "./fit-title";
import {
  BYLINE_FONTS,
  LABEL_FONTS,
  previewFonts,
  TITLE_FONTS,
  titleFontsForMeasuring
} from "./fonts.server";

/** Layout is in the design's units; the PNG is drawn at twice that. */
const DESIGN_WIDTH = 1200;
const DESIGN_HEIGHT = 630;

type Layout = {
  left: number;
  labelTop: number;
  titleTop: number;
  bylineTop: number;
  title: TitleFit;
};

/** The org-only route of the design (STACKS-829), without and with a figure. */
const LAYOUTS = {
  text: {
    left: 80,
    labelTop: 188,
    titleTop: 240,
    bylineTop: 474,
    title: {
      maxWidth: 721,
      maxLines: 3,
      largestSize: 56,
      smallestSize: 44,
      letterSpacingEm: -0.015
    }
  },
  figure: {
    left: 72,
    labelTop: 168,
    titleTop: 212,
    bylineTop: 480,
    title: {
      maxWidth: 520,
      maxLines: 4,
      largestSize: 46,
      smallestSize: 36,
      letterSpacingEm: -0.015
    }
  }
} satisfies Record<string, Layout>;

/** The figure card: at most 520×550 with 30px padding, its right edge fixed. */
const CARD = {
  right: 1160,
  top: 40,
  maxWidth: 520,
  maxHeight: 550,
  padding: 30,
  radius: 12
};

export type PreviewFigure = {
  /** A data URL of a format satori draws: PNG, JPEG, GIF, or SVG. */
  src: string;
  width: number;
  height: number;
};

export type SocialPreviewContent = {
  pubTypeText: string | null;
  titleText: string;
  bylineText: string | null;
  figure: PreviewFigure | null;
};

export async function renderSocialPreview(
  content: SocialPreviewContent
): Promise<Buffer> {
  const layout = content.figure ? LAYOUTS.figure : LAYOUTS.text;
  const titleSize = fitTitleSize(
    content.titleText,
    layout.title,
    measureWithFonts(titleFontsForMeasuring())
  );

  const svg = await satori(
    <div
      style={{
        display: "flex",
        position: "relative",
        width: DESIGN_WIDTH,
        height: DESIGN_HEIGHT
      }}
    >
      <img
        src={content.figure ? figureBackground : background}
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: DESIGN_WIDTH,
          height: DESIGN_HEIGHT
        }}
      />
      <Title text={content.titleText} fontSize={titleSize} layout={layout} />
      {content.pubTypeText && (
        <TypeLabel text={content.pubTypeText} layout={layout} />
      )}
      {content.bylineText && (
        <Byline text={content.bylineText} layout={layout} />
      )}
      {content.figure && <FigureCard figure={content.figure} />}
    </div>,
    { width: DESIGN_WIDTH, height: DESIGN_HEIGHT, fonts: previewFonts() }
  );
  return new Resvg(svg, {
    fitTo: { mode: "width", value: SOCIAL_PREVIEW_WIDTH }
  })
    .render()
    .asPng();
}

function Title({
  text,
  fontSize,
  layout
}: {
  text: string;
  fontSize: number;
  layout: Layout;
}) {
  return (
    <div
      style={{
        position: "absolute",
        display: "block",
        left: layout.left,
        top: layout.titleTop,
        width: layout.title.maxWidth,
        fontFamily: TITLE_FONTS.join(", "),
        fontWeight: 400,
        fontSize,
        lineHeight: 1.1,
        letterSpacing: layout.title.letterSpacingEm * fontSize,
        color: "white",
        lineClamp: layout.title.maxLines
      }}
    >
      {text}
    </div>
  );
}

function TypeLabel({ text, layout }: { text: string; layout: Layout }) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        alignItems: "center",
        left: layout.left,
        top: layout.labelTop,
        width: layout.title.maxWidth
      }}
    >
      <div
        style={{
          width: 10,
          height: 10,
          flexShrink: 0,
          marginRight: 12,
          borderRadius: 5,
          backgroundColor: "#e9e2ff"
        }}
      />
      <SingleLine
        text={text}
        style={{
          fontFamily: LABEL_FONTS.join(", "),
          fontSize: 16,
          lineHeight: 1.4,
          letterSpacing: 1.6,
          textTransform: "uppercase",
          color: "rgba(255, 255, 255, 0.72)"
        }}
      />
    </div>
  );
}

function Byline({ text, layout }: { text: string; layout: Layout }) {
  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        left: layout.left,
        top: layout.bylineTop,
        width: layout.title.maxWidth
      }}
    >
      <SingleLine
        text={text}
        style={{
          fontFamily: BYLINE_FONTS.join(", "),
          fontWeight: 600,
          fontSize: 24,
          lineHeight: 1.5,
          color: "white"
        }}
      />
    </div>
  );
}

function SingleLine({ text, style }: { text: string; style: CSSProperties }) {
  return (
    <div
      style={{
        display: "block",
        overflow: "hidden",
        whiteSpace: "nowrap",
        textOverflow: "ellipsis",
        ...style
      }}
    >
      {text}
    </div>
  );
}

/**
 * Scaled to fit inside the padding, never cropped. A wide figure keeps the
 * full width and the card gets shorter, centered vertically; a tall one keeps
 * the full height and the card narrows from the left.
 */
function FigureCard({ figure }: { figure: PreviewFigure }) {
  const innerWidth = CARD.maxWidth - 2 * CARD.padding;
  const innerHeight = CARD.maxHeight - 2 * CARD.padding;
  const scale = Math.min(
    innerWidth / figure.width,
    innerHeight / figure.height
  );
  const width = figure.width * scale;
  const height = figure.height * scale;
  const cardWidth = width + 2 * CARD.padding;
  const cardHeight = height + 2 * CARD.padding;

  return (
    <div
      style={{
        position: "absolute",
        display: "flex",
        left: CARD.right - cardWidth,
        top: CARD.top + (CARD.maxHeight - cardHeight) / 2,
        width: cardWidth,
        height: cardHeight,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: CARD.radius,
        backgroundColor: "white"
      }}
    >
      <img src={figure.src} style={{ width, height }} />
    </div>
  );
}
