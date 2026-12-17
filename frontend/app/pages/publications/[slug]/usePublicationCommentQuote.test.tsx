import RichTextEditor from "@/components/editor/RichTextEditor";
import { toMarkdownBlockquote } from "@/lib/markdown";
import {
  commentQuoteStorageKey,
  usePublicationCommentQuote
} from "@/pages/publications/[slug]/usePublicationCommentQuote";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import type { Editor } from "@tiptap/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PUBLICATION_ID = 7;
const STORAGE_KEY = commentQuoteStorageKey(PUBLICATION_ID);
const QUOTED_GAP_TITLE = { markdown: "> Gap title" };
const SMOOTH_SCROLL = { behavior: "smooth", block: "start" };

interface HookProps {
  isSignedIn: boolean;
  publicationId?: number;
}

function renderCommentQuoteHook({
  isSignedIn,
  reactStrictMode = false
}: {
  isSignedIn: boolean;
  reactStrictMode?: boolean;
}) {
  const setIsCommentsOpen = vi.fn();
  const initialProps: HookProps = { isSignedIn };
  const view = renderHook(
    ({ isSignedIn, publicationId = PUBLICATION_ID }: HookProps) =>
      usePublicationCommentQuote(publicationId, isSignedIn, setIsCommentsOpen),
    { initialProps, reactStrictMode }
  );
  return { ...view, setIsCommentsOpen };
}

function blockSessionStorage() {
  vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
    throw new DOMException("The operation is insecure.", "SecurityError");
  });
}

let commentsSection: HTMLElement;

beforeEach(() => {
  commentsSection = document.createElement("section");
  commentsSection.id = "comments";
  // jsdom has no scrollIntoView.
  commentsSection.scrollIntoView = vi.fn();
  document.body.append(commentsSection);
});

afterEach(() => {
  vi.restoreAllMocks();
  commentsSection.remove();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
});

describe("usePublicationCommentQuote", () => {
  it("prefills a quote for a signed-in reader, opening and scrolling to comments each time, even when the hash is already #comments", () => {
    window.history.replaceState(null, "", "#comments");
    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: true
    });

    act(() => result.current.quoteInComments("Gap title"));
    const firstPrefill = result.current.prefilledText;
    act(() => result.current.quoteInComments("Gap title"));

    expect(result.current.prefilledText).toEqual(QUOTED_GAP_TITLE);
    expect(result.current.prefilledText).not.toBe(firstPrefill);
    expect(setIsCommentsOpen.mock.calls).toEqual([[true], [true]]);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledTimes(2);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledWith(SMOOTH_SCROLL);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("stores a signed-out reader's quote for this publication, opening comments, where they're asked to sign in", () => {
    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: false
    });

    act(() => result.current.quoteInComments("Gap title"));

    expect(result.current.prefilledText).toBeUndefined();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe("> Gap title");
    expect(setIsCommentsOpen).toHaveBeenCalledExactlyOnceWith(true);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledExactlyOnceWith(
      SMOOTH_SCROLL
    );
  });

  it("prefills a stored quote once the reader signs in on the page, and clears it", () => {
    const { result, rerender, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: false
    });
    act(() => result.current.quoteInComments("Gap title"));

    rerender({ isSignedIn: true });

    expect(result.current.prefilledText).toEqual(QUOTED_GAP_TITLE);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(setIsCommentsOpen.mock.calls).toEqual([[true], [true]]);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledTimes(2);
  });

  it("prefills a stored quote on the signed-in load after the login page, and clears it", () => {
    sessionStorage.setItem(STORAGE_KEY, "> Gap title");

    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: true,
      reactStrictMode: true
    });

    expect(result.current.prefilledText).toEqual(QUOTED_GAP_TITLE);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    // Once, though StrictMode ran the effect twice: the first run took the quote.
    expect(setIsCommentsOpen).toHaveBeenCalledExactlyOnceWith(true);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledExactlyOnceWith(
      SMOOTH_SCROLL
    );
  });

  it("leaves a stored quote in place on a signed-out load", () => {
    sessionStorage.setItem(STORAGE_KEY, "> Gap title");

    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: false
    });

    expect(result.current.prefilledText).toBeUndefined();
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe("> Gap title");
    expect(setIsCommentsOpen).not.toHaveBeenCalled();
  });

  it("doesn't prefill another publication's stored quote", () => {
    const otherKey = commentQuoteStorageKey(PUBLICATION_ID + 1);
    sessionStorage.setItem(otherKey, "> Gap title");

    const { result } = renderCommentQuoteHook({ isSignedIn: true });

    expect(result.current.prefilledText).toBeUndefined();
    expect(sessionStorage.getItem(otherKey)).toBe("> Gap title");
  });

  it("drops the quote when the reader moves to another publication, not bringing it back on return", () => {
    const { result, rerender } = renderCommentQuoteHook({ isSignedIn: true });
    act(() => result.current.quoteInComments("Gap title"));
    expect(result.current.prefilledText).toEqual(QUOTED_GAP_TITLE);

    rerender({ isSignedIn: true, publicationId: PUBLICATION_ID + 1 });
    expect(result.current.prefilledText).toBeUndefined();

    rerender({ isSignedIn: true, publicationId: PUBLICATION_ID });
    expect(result.current.prefilledText).toBeUndefined();
  });

  it("still shows comments to a signed-out reader when storage is blocked", () => {
    blockSessionStorage();
    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: false
    });

    act(() => result.current.quoteInComments("Gap title"));

    expect(setIsCommentsOpen).toHaveBeenCalledExactlyOnceWith(true);
    expect(commentsSection.scrollIntoView).toHaveBeenCalledOnce();
  });

  it("drops an earlier stored quote when storing a later one fails, as when storage is full", () => {
    const { result, rerender } = renderCommentQuoteHook({ isSignedIn: false });
    act(() => result.current.quoteInComments("First gap"));
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe("> First gap");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException(
        "The quota has been exceeded.",
        "QuotaExceededError"
      );
    });

    act(() => result.current.quoteInComments("Second gap"));
    rerender({ isSignedIn: true });

    expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(result.current.prefilledText).toBeUndefined();
  });

  it("loads signed in without a quote when storage is blocked", () => {
    blockSessionStorage();

    const { result, setIsCommentsOpen } = renderCommentQuoteHook({
      isSignedIn: true
    });

    expect(result.current.prefilledText).toBeUndefined();
    expect(setIsCommentsOpen).not.toHaveBeenCalled();
  });

  it.each([
    ["a signed-in", true],
    ["a signed-out", false]
  ])(
    "doesn't prefill or store blank text for %s reader, still showing comments",
    (_, isSignedIn) => {
      const { result, setIsCommentsOpen } = renderCommentQuoteHook({
        isSignedIn
      });

      act(() => result.current.quoteInComments(" \r\n\t"));

      expect(result.current.prefilledText).toBeUndefined();
      expect(sessionStorage.getItem(STORAGE_KEY)).toBeNull();
      expect(setIsCommentsOpen).toHaveBeenCalledExactlyOnceWith(true);
    }
  );

  it("prefills finished markdown as given", () => {
    const markdown = "Gap:\n\n> **Gap title**";
    const { result } = renderCommentQuoteHook({ isSignedIn: true });

    act(() => result.current.prefillInComments(markdown));

    expect(result.current.prefilledText).toEqual({ markdown });
  });

  it.each([
    ["CRLF", "Gap title\r\n\r\nWhy it matters\r\n"],
    ["lone CR", "Gap title\r\rWhy it matters\r"]
  ])("quotes each line of %s text, without the carriage returns", (_, text) => {
    const { result } = renderCommentQuoteHook({ isSignedIn: true });

    act(() => result.current.quoteInComments(text));

    expect(result.current.prefilledText).toEqual({
      markdown: "> Gap title\n>\n> Why it matters"
    });
  });
});

describe("toMarkdownBlockquote", () => {
  it("keeps Markdown syntax in plain text literal, as one valid quote", async () => {
    const lines = [
      "> not a quote",
      ">",
      "- not a list",
      "1. not a list",
      "# not a heading",
      "---",
      "    indented",
      "**not bold** <b>not html</b> &nbsp; [not a link](https://example.org) `not code`"
    ];
    const { container } = render(<RichTextEditor />);
    const editor = await waitFor(() => {
      const dom = container.querySelector<HTMLElement & { editor?: Editor }>(
        ".ProseMirror"
      );
      if (!dom?.editor) throw new Error("The editor hasn't mounted yet");
      return dom.editor;
    });

    const doc = editor.schema.nodeFromJSON(
      editor.markdown!.parse(toMarkdownBlockquote(lines.join("\n\n")))
    );

    expect(() => doc.check()).not.toThrow();
    expect(doc.childCount).toBe(1);
    const quote = doc.child(0);
    expect(quote.type.name).toBe("blockquote");
    expect(quote.children.map((p) => [p.type.name, p.textContent])).toEqual(
      lines.map((line) => ["paragraph", line.trim()])
    );
    let hasMarks = false;
    doc.descendants((node) => {
      hasMarks ||= node.marks.length > 0;
    });
    expect(hasMarks).toBe(false);
  });
});
