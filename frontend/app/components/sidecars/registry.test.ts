import { defineSidecarHandler } from "@/components/sidecars/handler";
import { lazy } from "react";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { findHandler, sidecarHandlers } from "./registry";

function handler(type: string) {
  return defineSidecarHandler({
    type,
    slot: "after-body",
    scope: "publication",
    schema: z.unknown(),
    Component: lazy(() => Promise.resolve({ default: () => null }))
  });
}

const review = handler("org.example.review");
const reviewV2 = handler("org.example.review/v2");

describe("findHandler", () => {
  it.each([
    ["the bare type", "org.example.review", review],
    ["a version with no handler of its own", "org.example.review/v1", review],
    ["a version with a handler of its own", "org.example.review/v2", reviewV2]
  ])("matches %s", (_, type, expected) => {
    expect(findHandler(type, [review, reviewV2])).toBe(expected);
  });

  it("matches a versioned handler only to that version", () => {
    expect(findHandler("org.example.review", [reviewV2])).toBeUndefined();
    expect(findHandler("org.example.review/v1", [reviewV2])).toBeUndefined();
  });

  it("has no handler for an unknown type", () => {
    expect(findHandler("org.example.other", [review])).toBeUndefined();
    expect(findHandler("org.example.other/v1", [review])).toBeUndefined();
  });
});

describe("sidecarHandlers", () => {
  it("has one handler per type", () => {
    const types = sidecarHandlers.map((handler) => handler.type);
    expect(new Set(types).size).toBe(types.length);
  });
});
