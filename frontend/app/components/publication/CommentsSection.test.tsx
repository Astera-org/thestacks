import type { PrefilledText } from "@/components/editor/RichTextEditor";
import CommentsSection from "@/components/publication/CommentsSection";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 1 } })
}));

/** Lets a few animation frames pass, long enough for an unawaited focus. */
const waitFrames = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

async function renderClosedSection() {
  const queryClient = new QueryClient();
  const sectionWithPrefill = (
    isOpen: boolean,
    prefilledText?: PrefilledText
  ) => (
    <QueryClientProvider client={queryClient}>
      <CommentsSection
        publicationId={1}
        comments={[]}
        contributorsWithRoles={[]}
        isOpen={isOpen}
        prefilledText={prefilledText}
      />
    </QueryClientProvider>
  );
  const view = render(sectionWithPrefill(false));
  await waitFor(() =>
    expect(view.container.querySelector("[hidden] .ProseMirror")).not.toBeNull()
  );
  return {
    ...view,
    rerenderWithPrefill: (isOpen: boolean, prefilledText: PrefilledText) =>
      view.rerender(sectionWithPrefill(isOpen, prefilledText))
  };
}

afterEach(() => {
  // jsdom has no Web Animations API; each test stubs it.
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  sessionStorage.clear();
});

describe("CommentsSection prefilled text", () => {
  it("focuses the new-comment box only once the section has finished opening", async () => {
    HTMLElement.prototype.getAnimations = () => [];
    const { container, rerenderWithPrefill } = await renderClosedSection();
    const editorDom = container.querySelector<HTMLElement>(".ProseMirror")!;
    // As in a browser, the region animates only once it's no longer hidden.
    const region = editorDom.closest<HTMLElement>("[hidden]")!;
    let finishOpening = () => {};
    const opening = {
      finished: new Promise<void>((resolve) => (finishOpening = resolve))
    } as unknown as Animation;
    region.getAnimations = () => (region.hidden ? [] : [opening]);

    rerenderWithPrefill(true, { markdown: "> Gap title" });
    await waitFrames();
    expect(document.activeElement).not.toBe(editorDom);

    await act(async () => finishOpening());

    await waitFor(() => expect(document.activeElement).toBe(editorDom));
  });

  it("adds prefilled text to a closed section's new-comment box without focusing it", async () => {
    HTMLElement.prototype.getAnimations = () => [];
    const { container, rerenderWithPrefill } = await renderClosedSection();
    const editorDom = container.querySelector<HTMLElement>(".ProseMirror")!;

    rerenderWithPrefill(false, { markdown: "> Gap title" });
    await waitFor(() =>
      expect(editorDom.querySelector("blockquote")?.textContent).toBe(
        "Gap title"
      )
    );
    await waitFrames();

    expect(document.activeElement).not.toBe(editorDom);
  });
});
