import { revealTarget } from "@/lib/collapsibles";
import { useEffect } from "react";

const handleAnchorClick = (e: MouseEvent) => {
  // Modified clicks open the link elsewhere; myst-to-react's hash links scroll themselves.
  if (
    e.defaultPrevented ||
    e.button !== 0 ||
    e.metaKey ||
    e.ctrlKey ||
    e.shiftKey ||
    e.altKey
  ) {
    return;
  }
  if (!(e.target instanceof Element)) return;
  const anchor = e.target.closest('a[href^="#"]');
  if (!anchor?.closest("#publication-body")) return;
  if (anchor.hasAttribute("download")) return;
  const target = anchor.getAttribute("target");
  if (target && target.toLowerCase() !== "_self") return;

  const hash = anchor.getAttribute("href")?.slice(1);
  if (!hash) return;

  const element = document.getElementById(hash);
  if (element) {
    e.preventDefault();
    // Before scrolling: it opens any collapsed section the target is hidden in.
    void revealTarget(element);
    element.scrollIntoView({ behavior: "smooth", block: "start" });
    // Keeps React Router's state for this entry, its `key` and `idx`.
    window.history.replaceState(window.history.state, "", `#${hash}`);
  }
};

/**
 * Hook to handle scrolling to an anchor link in the publication body.
 * This ensures that clicking the same anchor link twice still scrolls to the
 * target element, which doesn't happen by default since the browser only scrolls
 * when the hash actually changes.
 *
 * Listens on `document`, as the body element is replaced when a sidecar body is
 * shown and the original comes back.
 */
export function useScrollToAnchorLink() {
  useEffect(() => {
    document.addEventListener("click", handleAnchorClick);
    return () => document.removeEventListener("click", handleAnchorClick);
  }, []);
}
