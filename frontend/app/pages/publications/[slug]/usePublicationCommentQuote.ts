import type { PrefilledText } from "@/components/editor/RichTextEditor";
import { toMarkdownBlockquote } from "@/lib/markdown";
import { useCallback, useEffect, useState } from "react";

export function commentQuoteStorageKey(publicationId: number) {
  return `comment-quote:${publicationId}`;
}

function storeQuote(publicationId: number, markdown: string) {
  const key = commentQuoteStorageKey(publicationId);
  try {
    // First, so a failed write doesn't leave an earlier quote in its place.
    sessionStorage.removeItem(key);
    sessionStorage.setItem(key, markdown);
  } catch {
    // Blocked (cookies off) or full: the reader quotes again once signed in.
  }
}

function takeStoredQuote(publicationId: number): string | null {
  const key = commentQuoteStorageKey(publicationId);
  try {
    const markdown = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return markdown;
  } catch {
    return null;
  }
}

/**
 * A signed-out reader's quote is stored in sessionStorage through the login
 * page's reload, and prefilled once they're signed in.
 */
export function usePublicationCommentQuote(
  publicationId: number | undefined,
  isSignedIn: boolean,
  setIsCommentsOpen: (isOpen: boolean) => void
) {
  // Tagged with its publication: the page stays mounted across links to another.
  const [publicationPrefill, setPublicationPrefill] = useState<{
    publicationId: number;
    prefilledText: PrefilledText;
  }>();
  if (
    publicationPrefill &&
    publicationPrefill.publicationId !== publicationId
  ) {
    setPublicationPrefill(undefined);
  }

  const showComments = useCallback(() => {
    setIsCommentsOpen(true);
    document
      .getElementById("comments")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [setIsCommentsOpen]);

  const prefillInComments = useCallback(
    (markdown: string) => {
      if (publicationId != null && markdown.trim() !== "") {
        if (isSignedIn) {
          setPublicationPrefill({ publicationId, prefilledText: { markdown } });
        } else {
          storeQuote(publicationId, markdown);
        }
      }
      showComments();
    },
    [publicationId, isSignedIn, showComments]
  );

  const quoteInComments = useCallback(
    (text: string) => {
      const trimmedText = text.trim();
      prefillInComments(trimmedText ? toMarkdownBlockquote(trimmedText) : "");
    },
    [prefillInComments]
  );

  useEffect(() => {
    if (!isSignedIn || publicationId == null) return;
    const markdown = takeStoredQuote(publicationId);
    if (markdown == null) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- restores a quote stored in sessionStorage, which the server render can't read
    setPublicationPrefill({ publicationId, prefilledText: { markdown } });
    showComments();
  }, [publicationId, isSignedIn, showComments]);

  return {
    prefilledText: publicationPrefill?.prefilledText,
    quoteInComments,
    prefillInComments
  };
}
