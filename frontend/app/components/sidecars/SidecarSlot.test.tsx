import type {
  AnySidecarHandler,
  ResolvedSidecar,
  SidecarSlotName
} from "@/components/sidecars/handler";
import type { Publication } from "@/types";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { lazy, type ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  sidecarBodyHeadings,
  SidecarBodySelector,
  SidecarSlot,
  SidecarsProvider,
  useSidecarBody
} from "./SidecarSlot";

/** While set, `org.example.flaky` throws when it renders. */
const flaky = { failing: false };

const showText = lazy(() =>
  Promise.resolve({
    default: ({ sidecar }: { sidecar: { data: { text: string } } }) => (
      <p>{sidecar.data.text}</p>
    )
  })
);

/** The handlers by type; each sidecar below sets its own slot. */
const handlers: Omit<AnySidecarHandler, "slot">[] = [
  {
    type: "org.example.note",
    scope: "publication",
    schema: z.object({ text: z.string() }),
    Component: showText
  },
  {
    type: "org.example.rewrite",
    scope: "publication",
    schema: z.object({ text: z.string() }),
    Component: showText,
    optionLabel: (data: { text: string }) => data.text
  },
  {
    type: "org.example.unsound",
    scope: "publication",
    schema: z.unknown(),
    Component: showText,
    optionLabel: () => {
      throw new Error("bad label");
    },
    headings: () => {
      throw new Error("bad headings");
    }
  },
  {
    type: "org.example.broken",
    scope: "publication",
    schema: z.unknown(),
    Component: lazy(() =>
      Promise.resolve({
        default: () => {
          throw new Error("boom");
        }
      })
    )
  },
  {
    type: "org.example.flaky",
    scope: "publication",
    schema: z.object({ text: z.string() }),
    Component: lazy(() =>
      Promise.resolve({
        default: ({ sidecar }: { sidecar: { data: { text: string } } }) => {
          if (flaky.failing) throw new Error("flaky");
          return <p>{sidecar.data.text}</p>;
        }
      })
    )
  }
];

function makeSidecar(
  id: string,
  slot: SidecarSlotName,
  text: string,
  type = "org.example.note"
): ResolvedSidecar {
  return {
    id,
    type,
    versionNumber: 1,
    // Just after midnight UTC, so a date formatted in a time zone behind UTC
    // would read Nov 30.
    createdAt: "2026-12-01T00:30:00.000Z",
    updatedAt: "2026-12-01T00:30:00.000Z",
    data: { text },
    handler: { ...handlers.find((handler) => handler.type === type)!, slot }
  };
}

/** The provider as the page wires it, choosing the body from `?body=`. */
function SidecarsAsOnPage({
  sidecars,
  versionKey = "pub/1",
  children
}: {
  sidecars: ResolvedSidecar[];
  versionKey?: string;
  children: ReactNode;
}) {
  return (
    <SidecarsProvider
      {...useSidecarBody(sidecars, versionKey)}
      publication={{} as Publication}
      actions={{ openComments: () => {}, prefillInComments: () => {} }}
    >
      {children}
    </SidecarsProvider>
  );
}

/** `?body=` asking for `selectedBody`, or none for the original body. */
function bodySearch(selectedBody: ResolvedSidecar | null): string {
  return selectedBody ? `body=${selectedBody.id}` : "";
}

function renderWithSidecars(
  children: ReactNode,
  sidecars: ResolvedSidecar[],
  selectedBody: ResolvedSidecar | null = null
) {
  return render(
    <MemoryRouter initialEntries={[`/?${bodySearch(selectedBody)}`]}>
      <SidecarsAsOnPage sidecars={sidecars}>{children}</SidecarsAsOnPage>
    </MemoryRouter>
  );
}

/** Renders the selector on a page whose URL already has another param. */
function renderSelectorInRouter(
  sidecars: ResolvedSidecar[],
  selectedBody: ResolvedSidecar | null = null,
  page: ReactNode = <SidecarBodySelector />
) {
  const router = createMemoryRouter(
    [
      {
        path: "/publications/:slug",
        element: <SidecarsAsOnPage sidecars={sidecars}>{page}</SidecarsAsOnPage>
      }
    ],
    {
      initialEntries: [
        `/publications/ravens?${["ref=home", bodySearch(selectedBody)].filter(Boolean).join("&")}`
      ]
    }
  );
  render(<RouterProvider router={router} />);
  return router;
}

/** React and the error boundary log a sidecar that throws. */
function silenceRenderErrors() {
  vi.spyOn(console, "error").mockImplementation(() => {});
}

const originalBody = <p>Original body</p>;

/**
 * A viewport at least `md` wide, or not, whose page overlay measures
 * `overlayHeight` tall.
 */
function onViewport({
  desktop,
  overlayHeight = 0
}: {
  desktop: boolean;
  overlayHeight?: number;
}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: desktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {}
  }));
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private onResize: ResizeObserverCallback) {}
      observe() {
        this.onResize(
          [
            {
              borderBoxSize: [{ inlineSize: 1024, blockSize: overlayHeight }]
            } as unknown as ResizeObserverEntry
          ],
          this as unknown as ResizeObserver
        );
      }
      disconnect() {}
    }
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("SidecarSlot", () => {
  it("renders each sidecar for its slot, and only those", async () => {
    renderWithSidecars(<SidecarSlot name="after-body" />, [
      makeSidecar("a1", "after-body", "First"),
      makeSidecar("a2", "after-body", "Second"),
      makeSidecar("b1", "before-body", "Before")
    ]);

    expect(await screen.findByText("First")).toBeTruthy();
    expect(screen.getByText("Second")).toBeTruthy();
    expect(screen.queryByText("Before")).toBeNull();
  });

  it("keeps rendering the others when one throws", async () => {
    silenceRenderErrors();
    renderWithSidecars(<SidecarSlot name="after-body" />, [
      makeSidecar("a1", "after-body", "", "org.example.broken"),
      makeSidecar("a2", "after-body", "Still here")
    ]);

    expect(await screen.findByText("Still here")).toBeTruthy();
  });

  it("hides its empty wrapper when its only sidecar throws", async () => {
    silenceRenderErrors();
    const { container } = renderWithSidecars(
      <SidecarSlot name="after-body" />,
      [makeSidecar("a1", "after-body", "", "org.example.broken")]
    );
    await waitFor(() =>
      expect(console.error).toHaveBeenCalledWith(
        "Sidecar a1 failed to render",
        expect.any(Error)
      )
    );

    const wrapper = container.firstElementChild;
    expect(wrapper?.matches(":empty")).toBe(true);
    expect(wrapper?.className).toContain("empty:hidden");
  });

  describe("page-overlay", () => {
    /** An overlay sidecar whose code loads through `load`. */
    function overlaySidecar(load: () => Promise<{ default: () => ReactNode }>) {
      const sidecar = makeSidecar("o1", "page-overlay", "Overlay");
      return {
        ...sidecar,
        handler: { ...sidecar.handler, Component: lazy(load) }
      };
    }

    it("renders outside the page on desktop", async () => {
      onViewport({ desktop: true });
      const { container } = renderWithSidecars(
        <SidecarSlot name="page-overlay" />,
        [makeSidecar("o1", "page-overlay", "Overlay")]
      );

      const overlay = await screen.findByText("Overlay");

      expect(container.contains(overlay)).toBe(false);
      expect(document.body.contains(overlay)).toBe(true);
    });

    it("pads the end of the page by its height on desktop", async () => {
      onViewport({ desktop: true, overlayHeight: 120 });
      renderWithSidecars(<SidecarSlot name="page-overlay" />, [
        makeSidecar("o1", "page-overlay", "Overlay")
      ]);

      const overlay = (await screen.findByText("Overlay")).closest(".fixed");
      const spacer = overlay?.nextElementSibling as HTMLElement | null;

      expect(spacer?.getAttribute("aria-hidden")).toBe("true");
      expect(spacer?.style.height).toBe("120px");
    });

    it("leaves no spacer when it renders nothing", async () => {
      onViewport({ desktop: true, overlayHeight: 0 });
      const load = vi.fn(() => Promise.resolve({ default: () => null }));
      renderWithSidecars(<SidecarSlot name="page-overlay" />, [
        overlaySidecar(load)
      ]);

      await waitFor(() => expect(load).toHaveBeenCalled());

      expect(document.body.querySelector("[aria-hidden]")).toBeNull();
    });

    it("isn't rendered, or its code loaded, on mobile", async () => {
      onViewport({ desktop: false });
      const load = vi.fn(() =>
        Promise.resolve({ default: () => <p>Overlay</p> })
      );
      renderWithSidecars(<SidecarSlot name="page-overlay" />, [
        overlaySidecar(load)
      ]);

      await new Promise((resolve) => setTimeout(resolve, 0));

      expect(screen.queryByText("Overlay")).toBeNull();
      expect(load).not.toHaveBeenCalled();
    });
  });

  describe("replace-body", () => {
    const body = makeSidecar("r1", "replace-body", "Sidecar body");
    const broken = makeSidecar("r2", "replace-body", "", "org.example.broken");

    it("shows the original body when no sidecar is selected", () => {
      renderWithSidecars(
        <SidecarSlot name="replace-body" fallback={originalBody} />,
        [body]
      );

      expect(screen.getByText("Original body")).toBeTruthy();
    });

    it("shows the selected sidecar in place of the original body", async () => {
      renderWithSidecars(
        <SidecarSlot name="replace-body" fallback={originalBody} />,
        [body],
        body
      );

      expect(await screen.findByText("Sidecar body")).toBeTruthy();
      expect(screen.queryByText("Original body")).toBeNull();
    });

    it("falls back to the original body when the sidecar throws", async () => {
      silenceRenderErrors();
      renderWithSidecars(
        <SidecarSlot name="replace-body" fallback={originalBody} />,
        [broken],
        broken
      );

      expect(await screen.findByText("Original body")).toBeTruthy();
    });
  });
});

describe.each(["replace-body", "after-body"] as const)(
  "a failed %s sidecar",
  (slot) => {
    const sidecar = makeSidecar("f1", slot, "Retried", "org.example.flaky");

    /**
     * Renders the sidecar on `pub/1` and waits for it to fail. Returns a
     * rerender that no longer fails, on the given version and revision.
     */
    async function renderFailedSidecar() {
      silenceRenderErrors();
      flaky.failing = true;
      const onPage = (versionKey: string, updatedAt: string) => (
        <MemoryRouter initialEntries={["/?body=f1"]}>
          <SidecarsAsOnPage
            sidecars={[{ ...sidecar, updatedAt }]}
            versionKey={versionKey}
          >
            <SidecarSlot name={slot} fallback={originalBody} />
          </SidecarsAsOnPage>
        </MemoryRouter>
      );
      const { rerender } = render(onPage("pub/1", sidecar.updatedAt));
      await waitFor(() =>
        expect(console.error).toHaveBeenCalledWith(
          "Sidecar f1 failed to render",
          expect.any(Error)
        )
      );
      flaky.failing = false;
      return (versionKey: string, updatedAt: string) =>
        rerender(onPage(versionKey, updatedAt));
    }

    it("is retried on the next version", async () => {
      const rerenderOn = await renderFailedSidecar();
      rerenderOn("pub/2", sidecar.updatedAt);

      expect(await screen.findByText("Retried")).toBeTruthy();
    });

    it("is retried once revised", async () => {
      const rerenderOn = await renderFailedSidecar();
      rerenderOn("pub/1", "2026-12-02T00:00:00.000Z");

      expect(await screen.findByText("Retried")).toBeTruthy();
    });
  }
);

describe("SidecarBodySelector", () => {
  const rewrite = makeSidecar(
    "r1",
    "replace-body",
    "Plain-language rewrite",
    "org.example.rewrite"
  );
  const unlabelled = makeSidecar("r2", "replace-body", "");

  beforeAll(() => {
    // Radix Select scrolls its options into view, which jsdom can't.
    Element.prototype.scrollIntoView = vi.fn();
  });

  it("is hidden when no sidecar replaces the body", () => {
    renderSelectorInRouter([makeSidecar("a1", "after-body", "Notes")]);

    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("lists the original body first, then each sidecar", async () => {
    renderSelectorInRouter([rewrite, unlabelled]);

    fireEvent.click(screen.getByLabelText("Showing"));
    const options = await screen.findAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual([
      "Original",
      "Plain-language rewrite",
      "org.example.note (updated Dec 1, 2026)"
    ]);
  });

  it("names a body by its type when its label can't be made", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const unsound = makeSidecar(
      "r3",
      "replace-body",
      "",
      "org.example.unsound"
    );
    const undated = {
      ...makeSidecar("r4", "replace-body", ""),
      updatedAt: "not a date"
    };
    renderSelectorInRouter([unsound, undated]);

    fireEvent.click(screen.getByLabelText("Showing"));
    const options = await screen.findAllByRole("option");

    expect(options.map((option) => option.textContent)).toEqual([
      "Original",
      "org.example.unsound",
      "org.example.note"
    ]);
    expect(console.error).toHaveBeenCalledWith(
      "Sidecar r3 has no usable label",
      expect.any(Error)
    );
    expect(console.error).toHaveBeenCalledWith(
      "Sidecar r4 has no usable label",
      expect.any(RangeError)
    );
  });

  it("shows the original body and stops offering the chosen body when it throws", async () => {
    silenceRenderErrors();
    const broken = makeSidecar("r3", "replace-body", "", "org.example.broken");
    renderSelectorInRouter(
      [rewrite, broken],
      broken,
      <>
        <SidecarBodySelector />
        <SidecarSlot name="replace-body" fallback={originalBody} />
      </>
    );

    expect(await screen.findByText("Original body")).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByRole("combobox").textContent).toBe("Original")
    );
    fireEvent.click(screen.getByLabelText("Showing"));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual([
      "Original",
      "Plain-language rewrite"
    ]);
  });

  // Radix reports a choice only when it differs from the current one.
  it.each([
    [
      "a sidecar",
      null,
      "Plain-language rewrite",
      "r1",
      "Plain-language rewrite"
    ],
    ["the original body", rewrite, "Original", "original", "Original body"]
  ])(
    "puts %s in ?body= and shows it when chosen",
    async (_, selected, label, body, shown) => {
      const router = renderSelectorInRouter(
        [rewrite, unlabelled],
        selected,
        <>
          <SidecarBodySelector />
          <div data-testid="page-body">
            <SidecarSlot name="replace-body" fallback={originalBody} />
          </div>
        </>
      );

      fireEvent.click(screen.getByLabelText("Showing"));
      fireEvent.click(await screen.findByRole("option", { name: label }));

      await waitFor(() =>
        expect(router.state.location.search).toBe(`?ref=home&body=${body}`)
      );
      // In the page, not the selector, which shows the same label.
      expect(
        await within(screen.getByTestId("page-body")).findByText(shown)
      ).toBeTruthy();
    }
  );
});

describe("sidecarBodyHeadings", () => {
  it("gives no headings when the handler's headings throw", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    expect(
      sidecarBodyHeadings(
        makeSidecar("r1", "replace-body", "", "org.example.unsound")
      )
    ).toEqual([]);
    expect(console.error).toHaveBeenCalledOnce();
  });
});
