import CommentEditor from "@/components/comments/CommentEditor";
import type { PrefilledText } from "@/components/editor/RichTextEditor";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor
} from "@testing-library/react";
import type { Editor } from "@tiptap/core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const DRAFT_KEY = "comment-draft:test";

function storeDraft(markdown: string) {
  sessionStorage.setItem(DRAFT_KEY, JSON.stringify(markdown));
}

function findTipTapEditor(container: HTMLElement): Promise<Editor> {
  return waitFor(() => {
    const dom = container.querySelector<HTMLElement & { editor?: Editor }>(
      ".ProseMirror"
    );
    if (!dom?.editor) throw new Error("The editor hasn't mounted yet");
    return dom.editor;
  });
}

function outlineBlocks(editor: Editor) {
  return editor.state.doc.children.map((block) =>
    block.type.name === "blockquote"
      ? [block.type.name, block.children.map((child) => child.textContent)]
      : [block.type.name, block.textContent]
  );
}

function caretBlock(editor: Editor) {
  const { $from } = editor.state.selection;
  return { index: $from.index(0), text: $from.node(1).textContent };
}

const submitButton = () => screen.queryByRole("button", { name: "Submit" });

/** Lets a few animation frames pass, long enough for an unawaited focus. */
const waitFrames = () =>
  act(async () => {
    for (let i = 0; i < 3; i++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });

function stubRunningAnimation(element: HTMLElement) {
  let finish = () => {};
  const finished = new Promise<void>((resolve) => (finish = resolve));
  const animation = { finished } as unknown as Animation;
  element.getAnimations = () => [animation];
  return finish;
}

function renderCommentEditor({
  prefilledText,
  onSubmit = vi.fn(),
  reactStrictMode = false
}: {
  prefilledText?: PrefilledText;
  onSubmit?: (body: string) => void | Promise<void>;
  reactStrictMode?: boolean;
} = {}) {
  const editorWithPrefill = (next?: PrefilledText) => (
    <CommentEditor
      name="new-comment"
      draftKey={DRAFT_KEY}
      collapsible
      onSubmit={onSubmit}
      prefilledText={next}
    />
  );
  const view = render(editorWithPrefill(prefilledText), { reactStrictMode });
  return {
    ...view,
    rerenderWithPrefill: (next?: PrefilledText) =>
      view.rerender(editorWithPrefill(next))
  };
}

beforeEach(() => {
  // jsdom has no Web Animations API: nothing is animating.
  HTMLElement.prototype.getAnimations = () => [];
});

afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  sessionStorage.clear();
});

describe("CommentEditor prefilled text", () => {
  it("adds after the draft without rewriting it, opens the editor, and leaves the caret on a new line", async () => {
    // A draft ending in an empty line, as the editor writes it.
    storeDraft("My draft\n\n\n\n&nbsp;");
    const onSubmit = vi.fn();
    const { container, rerenderWithPrefill } = renderCommentEditor({
      onSubmit
    });
    const editor = await findTipTapEditor(container);
    const draftParagraph = editor.state.doc.child(0);
    expect(submitButton()).toBeNull();

    rerenderWithPrefill({
      markdown: "> **Gap title**\n>\n> Why it matters"
    });

    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["paragraph", "My draft"],
        ["blockquote", ["Gap title", "Why it matters"]],
        ["paragraph", ""]
      ])
    );
    expect(editor.state.doc.child(0)).toBe(draftParagraph);
    expect(caretBlock(editor)).toEqual({ index: 2, text: "" });

    fireEvent.click(submitButton()!);
    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith(
        "My draft\n\n> **Gap title**\n>\n> Why it matters"
      )
    );
  });

  it("doesn't add the same text twice, and moves the caret back after it", async () => {
    // Written differently by the editor (`**`), so only the parsed text matches.
    const markdown = "> __Gap title__";
    const { container, rerenderWithPrefill } = renderCommentEditor({
      prefilledText: { markdown }
    });
    const editor = await findTipTapEditor(container);
    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );
    editor.commands.setTextSelection(1);

    rerenderWithPrefill({ markdown });

    await waitFor(() =>
      expect(caretBlock(editor)).toEqual({ index: 1, text: "" })
    );
    expect(outlineBlocks(editor)).toEqual([
      ["blockquote", ["Gap title"]],
      ["paragraph", ""]
    ]);
  });

  it("opens with the caret after the prefilled text a restored draft already ends in", async () => {
    storeDraft("> Gap title");
    const { container } = renderCommentEditor({
      prefilledText: { markdown: "> Gap title" },
      reactStrictMode: true
    });
    const editor = await findTipTapEditor(container);

    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );
    expect(caretBlock(editor)).toEqual({ index: 1, text: "" });
    expect(submitButton()).not.toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  });

  it("puts the caret on a new line right after text the comment already holds, not at the end", async () => {
    storeDraft("> Gap title\n\nMy reply");
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);

    rerenderWithPrefill({ markdown: "> Gap title" });

    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
    expect(outlineBlocks(editor)).toEqual([
      ["blockquote", ["Gap title"]],
      ["paragraph", ""],
      ["paragraph", "My reply"]
    ]);
    expect(caretBlock(editor)).toEqual({ index: 1, text: "" });
  });

  it.each([
    ["given on mount", true],
    ["given later", false]
  ])("ignores blank text %s, leaving the editor closed", async (_, onMount) => {
    storeDraft("My draft");
    const prefilledText = { markdown: " &nbsp;\r\n\t" };
    const { container, rerenderWithPrefill } = renderCommentEditor({
      prefilledText: onMount ? prefilledText : undefined
    });
    const editor = await findTipTapEditor(container);

    rerenderWithPrefill(prefilledText);
    await waitFrames();

    expect(outlineBlocks(editor)).toEqual([["paragraph", "My draft"]]);
    expect(document.activeElement).not.toBe(editor.view.dom);
    expect(submitButton()).toBeNull();
  });

  it("ignores Markdown the editor can't hold, such as an empty quote line", async () => {
    storeDraft("My draft");
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);

    rerenderWithPrefill({ markdown: "Gap title\n\n>" });
    await waitFrames();

    expect(outlineBlocks(editor)).toEqual([["paragraph", "My draft"]]);
    expect(document.activeElement).not.toBe(editor.view.dom);
  });

  it("adds every block of a template, even after a draft starting the same way", async () => {
    storeDraft("**Summary**\n\n- Point one\n\nA question of my own");
    const { container } = renderCommentEditor({
      prefilledText: {
        markdown: "**Summary**\n\n- Point one\n\nWhat would help:"
      }
    });
    const editor = await findTipTapEditor(container);

    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["paragraph", "Summary"],
        ["bulletList", "Point one"],
        ["paragraph", "A question of my own"],
        ["paragraph", "Summary"],
        ["bulletList", "Point one"],
        ["paragraph", "What would help:"],
        ["paragraph", ""]
      ])
    );
  });

  it("focuses only once the elements around the editor stop animating", async () => {
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);
    const finishAnimating = stubRunningAnimation(container);

    rerenderWithPrefill({ markdown: "> Gap title" });
    await waitFrames();
    expect(document.activeElement).not.toBe(editor.view.dom);

    await act(async () => finishAnimating());

    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  });

  it("doesn't wait on an element around the editor that animates forever", async () => {
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);
    const spinner = {
      finished: new Promise<void>(() => {}),
      effect: { getComputedTiming: () => ({ endTime: Infinity }) }
    } as unknown as Animation;
    container.getAnimations = () => [spinner];

    rerenderWithPrefill({ markdown: "> Gap title" });

    await waitFor(() => expect(document.activeElement).toBe(editor.view.dom));
  });

  it("doesn't focus for prefilled text withdrawn before the editor could be focused", async () => {
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);
    const finishAnimating = stubRunningAnimation(container);
    rerenderWithPrefill({ markdown: "> Gap title" });
    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );

    rerenderWithPrefill(undefined);
    await act(async () => finishAnimating());
    await waitFrames();

    expect(document.activeElement).not.toBe(editor.view.dom);
  });

  it("doesn't focus when cancelled before the elements around the editor stop animating", async () => {
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);
    const finishAnimating = stubRunningAnimation(container);
    rerenderWithPrefill({ markdown: "> Gap title" });
    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => finishAnimating());
    await waitFrames();

    expect(submitButton()).toBeNull();
    expect(document.activeElement).not.toBe(editor.view.dom);
  });

  it("doesn't focus when an element around the editor starts animating again, as a closing section does", async () => {
    const { container, rerenderWithPrefill } = renderCommentEditor();
    const editor = await findTipTapEditor(container);
    const finishOpening = stubRunningAnimation(container);
    rerenderWithPrefill({ markdown: "> Gap title" });
    await waitFrames();

    stubRunningAnimation(container);
    await act(async () => finishOpening());
    await waitFrames();

    expect(document.activeElement).not.toBe(editor.view.dom);
  });

  it.each([
    ["a longer quote", "> alphabet", ["blockquote", ["alphabet"]]],
    ["a code block", "```\n> alpha\n```", ["codeBlock", "> alpha"]]
  ])(
    "adds a quote whose text %s in the draft contains",
    async (_, draft, draftBlock) => {
      storeDraft(draft);
      const { container } = renderCommentEditor({
        prefilledText: { markdown: "> alpha" }
      });
      const editor = await findTipTapEditor(container);

      await waitFor(() =>
        expect(outlineBlocks(editor)).toEqual([
          draftBlock,
          ["blockquote", ["alpha"]],
          ["paragraph", ""]
        ])
      );
    }
  );

  it("adds text prefilled during a submit once the submit ends, keeping the editor open", async () => {
    storeDraft("My comment");
    let finishSubmit = () => {};
    const onSubmit = vi.fn(
      () => new Promise<void>((resolve) => (finishSubmit = resolve))
    );
    const { container, rerenderWithPrefill } = renderCommentEditor({
      onSubmit
    });
    const editor = await findTipTapEditor(container);
    fireEvent.click(screen.getByRole("textbox"));
    fireEvent.click(submitButton()!);
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith("My comment"));

    rerenderWithPrefill({ markdown: "> Gap title" });
    await act(async () => finishSubmit());

    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );
    expect(submitButton()).not.toBeNull();
  });

  it("doesn't add the text again once the comment holding it is sent", async () => {
    const onSubmit = vi.fn();
    const { container } = renderCommentEditor({
      prefilledText: { markdown: "> Gap title" },
      onSubmit
    });
    const editor = await findTipTapEditor(container);
    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([
        ["blockquote", ["Gap title"]],
        ["paragraph", ""]
      ])
    );

    fireEvent.click(submitButton()!);

    await waitFor(() => expect(onSubmit).toHaveBeenCalledOnce());
    await waitFor(() =>
      expect(outlineBlocks(editor)).toEqual([["paragraph", ""]])
    );
  });
});
