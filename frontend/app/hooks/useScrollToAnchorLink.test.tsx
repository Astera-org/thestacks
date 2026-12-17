import { renderHook, waitFor } from "@testing-library/react";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { useScrollToAnchorLink } from "./useScrollToAnchorLink";

const scrollIntoView = vi.fn();

function mountBody() {
  const body = document.createElement("div");
  body.id = "publication-body";
  body.innerHTML = `
    <a href="#fn1">1</a>
    <details><summary>Notes</summary><p id="fn1">Footnote</p></details>
  `;
  document.body.append(body);
  return body;
}

const footnoteSection = () =>
  document.querySelector<HTMLDetailsElement>("#publication-body details");

function clickFootnoteLink() {
  const link = document.querySelector<HTMLAnchorElement>(
    '#publication-body a[href="#fn1"]'
  );
  const event = new MouseEvent("click", { bubbles: true, cancelable: true });
  link?.dispatchEvent(event);
  return event;
}

function requireFootnoteLink() {
  const link = document.querySelector<HTMLAnchorElement>(
    '#publication-body a[href="#fn1"]'
  );
  assert(link, "footnote link is not mounted");
  return link;
}

beforeEach(() => {
  Element.prototype.scrollIntoView = scrollIntoView;
  // jsdom has no Web Animations API
  HTMLElement.prototype.getAnimations = () => [];
});

afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  document.body.innerHTML = "";
  scrollIntoView.mockClear();
  window.history.replaceState(null, "", "/");
});

describe("useScrollToAnchorLink", () => {
  it("scrolls to an in-body anchor's target, opening the collapsed section it's in", async () => {
    mountBody();
    renderHook(() => useScrollToAnchorLink());

    const event = clickFootnoteLink();

    expect(event.defaultPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(window.location.hash).toBe("#fn1");
    await waitFor(() => expect(footnoteSection()?.open).toBe(true));
  });

  it("still handles anchors after the body element is replaced, as when a sidecar body is shown and the original comes back", async () => {
    mountBody();
    renderHook(() => useScrollToAnchorLink());

    document.getElementById("publication-body")?.remove();
    mountBody();
    const event = clickFootnoteLink();

    expect(event.defaultPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalled();
    await waitFor(() => expect(footnoteSection()?.open).toBe(true));
  });

  it("handles anchors in a body mounted after the page, as when it loads on a sidecar body", () => {
    renderHook(() => useScrollToAnchorLink());

    mountBody();
    const event = clickFootnoteLink();

    expect(event.defaultPrevented).toBe(true);
  });

  it("leaves anchors outside the body to the browser", () => {
    mountBody();
    const outside = document.createElement("a");
    outside.href = "#fn1";
    document.body.append(outside);
    renderHook(() => useScrollToAnchorLink());

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    outside.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("stops listening on unmount", () => {
    mountBody();
    const { unmount } = renderHook(() => useScrollToAnchorLink());

    unmount();
    const event = clickFootnoteLink();

    expect(event.defaultPrevented).toBe(false);
  });

  it.each(["metaKey", "ctrlKey", "shiftKey", "altKey"] as const)(
    "leaves a click with %s held to the browser, which opens the link elsewhere",
    (modifier) => {
      mountBody();
      renderHook(() => useScrollToAnchorLink());

      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        [modifier]: true
      });
      requireFootnoteLink().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(false);
      expect(scrollIntoView).not.toHaveBeenCalled();
      expect(window.location.hash).toBe("");
    }
  );

  it("handles a click on an element nested inside an in-body anchor", async () => {
    mountBody();
    const link = document.querySelector('#publication-body a[href="#fn1"]');
    if (link) link.innerHTML = "<sup>1</sup>";
    renderHook(() => useScrollToAnchorLink());

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    link?.querySelector("sup")?.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(true);
    expect(scrollIntoView).toHaveBeenCalled();
    expect(window.location.hash).toBe("#fn1");
    await waitFor(() => expect(footnoteSection()?.open).toBe(true));
  });

  it("leaves a click another handler already prevented alone", () => {
    const body = mountBody();
    body.addEventListener("click", (e) => e.preventDefault());
    renderHook(() => useScrollToAnchorLink());

    requireFootnoteLink().dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );

    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("");
  });

  it("leaves a non-primary button click to the browser", () => {
    mountBody();
    renderHook(() => useScrollToAnchorLink());

    const event = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      button: 1
    });
    requireFootnoteLink().dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it.each([
    ["target", "_blank"],
    ["download", ""]
  ])("leaves an anchor with %s=%j to the browser", (name, value) => {
    mountBody();
    requireFootnoteLink().setAttribute(name, value);
    renderHook(() => useScrollToAnchorLink());

    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    requireFootnoteLink().dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("keeps the router's history state when it updates the hash", () => {
    mountBody();
    window.history.replaceState({ key: "entry", idx: 3 }, "", "/");
    renderHook(() => useScrollToAnchorLink());

    requireFootnoteLink().dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true })
    );

    expect(window.location.hash).toBe("#fn1");
    expect(window.history.state).toEqual({ key: "entry", idx: 3 });
  });

  it.each(["_self", "_SELF"])(
    "handles an anchor with target=%s like one without a target",
    async (target) => {
      mountBody();
      requireFootnoteLink().setAttribute("target", target);
      renderHook(() => useScrollToAnchorLink());

      const event = new MouseEvent("click", {
        bubbles: true,
        cancelable: true
      });
      requireFootnoteLink().dispatchEvent(event);

      expect(event.defaultPrevented).toBe(true);
      expect(scrollIntoView).toHaveBeenCalledWith({
        behavior: "smooth",
        block: "start"
      });
      expect(window.location.hash).toBe("#fn1");
      await waitFor(() => expect(footnoteSection()?.open).toBe(true));
    }
  );
});
