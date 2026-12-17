import type { Heading } from "@/types";
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useActiveHeading } from "./useActiveHeading";

const headings: Heading[] = [
  { depth: 2, hasChildren: false, id: "methods", text: "Methods" }
];

const observed: Element[] = [];
let content: HTMLElement;

/** jsdom has no IntersectionObserver; this one records what it observes. */
class RecordingIntersectionObserver {
  observe(element: Element) {
    observed.push(element);
  }
  disconnect() {}
}

beforeEach(() =>
  vi.stubGlobal("IntersectionObserver", RecordingIntersectionObserver)
);

afterEach(() => {
  vi.unstubAllGlobals();
  observed.length = 0;
  content.remove();
});

describe("useActiveHeading", () => {
  it("tracks headings that a lazily loaded body adds after it runs", async () => {
    // The content section while a sidecar body's code loads.
    content = document.createElement("section");
    content.id = "publication-content";
    document.body.append(content);
    renderHook(() => useActiveHeading(headings));
    expect(observed).toEqual([]);

    const heading = document.createElement("h2");
    heading.id = "methods";
    content.append(heading);

    await waitFor(() => expect(observed).toContain(heading));
  });
});
