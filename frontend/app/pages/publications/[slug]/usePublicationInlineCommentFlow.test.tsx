import { usePublicationInlineCommentFlow } from "@/pages/publications/[slug]/usePublicationInlineCommentFlow";
import type { User } from "@/types";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { SELECTION, resetCommentForm } = vi.hoisted(() => ({
  SELECTION: {
    anchor: "Selected text",
    pre: "",
    post: "",
    isCode: false,
    anchorHtml: null
  },
  resetCommentForm: vi.fn()
}));

vi.mock("@/hooks/useBreakpoint", () => ({ useBreakpoint: () => true }));
vi.mock("@/hooks/useInlineCommentSelection", () => ({
  useInlineCommentSelection: () => ({
    selectionRect: null,
    selectionValidation: { disabled: false },
    captureAndStoreSelection: () => SELECTION,
    resetCommentForm
  })
}));

function renderFlowSignedOut() {
  let user: User | null = null;
  const view = renderHook(() => usePublicationInlineCommentFlow(user));
  const signInFromAnotherTab = () => {
    user = { id: 1, username: "ada" } as User;
    view.rerender();
  };
  return { ...view, signInFromAnotherTab };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("usePublicationInlineCommentFlow", () => {
  it("drops a signed-out reader's selection when they dismiss the sign-in modal, so signing in later from a gap doesn't open its comment sheet", () => {
    const { result } = renderHook(() => usePublicationInlineCommentFlow(null));
    act(() => result.current.handleBubbleMenuClick());
    expect(result.current.showAuthModal).toBe(true);
    expect(result.current.pendingSelectionData).toEqual(SELECTION);

    act(() => result.current.onAuthModalOpenChange(false));

    expect(result.current.showAuthModal).toBe(false);
    expect(result.current.pendingSelectionData).toBeNull();
    expect(resetCommentForm).toHaveBeenCalledOnce();

    act(() => result.current.onAuthModalOpenChange(true));
    act(() => result.current.handleAuthSuccess());

    expect(result.current.showAuthModal).toBe(false);
    expect(result.current.showInlineCommentSheet).toBe(false);
  });

  it("drops a pending selection when the sign-in modal is opened from a gap, so signing in doesn't open its comment sheet", () => {
    const { result } = renderHook(() => usePublicationInlineCommentFlow(null));
    act(() => result.current.handleBubbleMenuClick());
    expect(result.current.pendingSelectionData).toEqual(SELECTION);

    act(() => result.current.onAuthModalOpenChange(true));

    expect(result.current.showAuthModal).toBe(true);
    expect(result.current.pendingSelectionData).toBeNull();
    expect(resetCommentForm).toHaveBeenCalledOnce();

    act(() => result.current.handleAuthSuccess());

    expect(result.current.showAuthModal).toBe(false);
    expect(result.current.showInlineCommentSheet).toBe(false);
  });

  it("closes the sign-in modal opened from a gap when the reader signs in in another tab, without opening the comment sheet", () => {
    const { result, signInFromAnotherTab } = renderFlowSignedOut();
    act(() => result.current.onAuthModalOpenChange(true));
    expect(result.current.showAuthModal).toBe(true);

    signInFromAnotherTab();

    expect(result.current.showAuthModal).toBe(false);
    expect(result.current.showInlineCommentSheet).toBe(false);
  });

  it("closes the sign-in modal opened from the bubble when the reader signs in in another tab, opening the selection's comment sheet", () => {
    const { result, signInFromAnotherTab } = renderFlowSignedOut();
    act(() => result.current.handleBubbleMenuClick());
    expect(result.current.showAuthModal).toBe(true);

    signInFromAnotherTab();

    expect(result.current.showAuthModal).toBe(false);
    expect(result.current.showInlineCommentSheet).toBe(true);
    expect(result.current.pendingSelectionData).toEqual(SELECTION);
  });
});
