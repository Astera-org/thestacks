import {
  defineSidecarHandler,
  type ResolvedSidecar
} from "@/components/sidecars/handler";
import { resolveSidecarsForVersion } from "@/components/sidecars/resolveSidecars";
import {
  act,
  render,
  renderHook,
  screen,
  waitFor
} from "@testing-library/react";
import { lazy, useLayoutEffect } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { usePublicationSidecars } from "./usePublicationSidecars";

vi.mock("@/components/sidecars/resolveSidecars", () => ({
  resolveSidecarsForVersion: vi.fn()
}));

const PUB = "01ARZ3NDEKTSV4RRFFQ69G5FAV";

const notes = defineSidecarHandler({
  type: "org.example.notes",
  slot: "after-body",
  scope: "publication",
  schema: z.unknown(),
  Component: lazy(() => Promise.resolve({ default: () => null }))
});

function makeSidecar(id: string, versionNumber: number): ResolvedSidecar {
  return {
    id,
    type: "org.example.notes",
    versionNumber,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    data: {},
    handler: notes
  };
}

/** Never settles unless aborted, then rejects as the real resolver does. */
function pendingUntilAborted({ signal }: { signal?: AbortSignal }) {
  return new Promise<ResolvedSidecar[]>((_, reject) =>
    signal?.addEventListener("abort", () => reject(signal.reason))
  );
}

/** Holds each request open until the test answers it, even after an abort. */
function answerRequestsByHand() {
  const requests: {
    signal?: AbortSignal;
    answer: (sidecars: ResolvedSidecar[]) => void;
  }[] = [];
  vi.mocked(resolveSidecarsForVersion).mockImplementation(
    ({ signal }) =>
      new Promise((answer) => {
        requests.push({ signal, answer });
      })
  );
  return requests;
}

/**
 * Answers each request synchronously when the test says, so an answer can
 * land between a commit and the effect cleanup that would abort it.
 */
function answerRequestsSynchronously() {
  const answers: ((sidecars: ResolvedSidecar[]) => void)[] = [];
  vi.mocked(resolveSidecarsForVersion).mockImplementation(
    () =>
      ({
        then(onAnswer: (sidecars: ResolvedSidecar[]) => void) {
          answers.push(onAnswer);
          return { catch: () => undefined };
        }
      }) as unknown as Promise<ResolvedSidecar[]>
  );
  return answers;
}

/** Lets settled promises' callbacks run. */
function flushPromiseCallbacks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Renders the hook on `versionNumber`, which `rerender` changes. */
function renderOnVersion(versionNumber: number) {
  return renderHook(({ version }) => usePublicationSidecars(PUB, version), {
    initialProps: { version: versionNumber }
  });
}

afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("usePublicationSidecars", () => {
  it("loads the version's sidecars after the first render", async () => {
    const sidecars = [makeSidecar("n1", 2)];
    vi.mocked(resolveSidecarsForVersion).mockResolvedValue(sidecars);
    const rendered: (readonly ResolvedSidecar[])[] = [];

    const { result } = renderHook(() => {
      const value = usePublicationSidecars(PUB, 2);
      rendered.push(value);
      return value;
    });

    expect(rendered[0]).toEqual([]);
    await waitFor(() => expect(result.current).toBe(sidecars));
    expect(resolveSidecarsForVersion).toHaveBeenCalledExactlyOnceWith({
      publicationId: PUB,
      versionNumber: 2,
      signal: expect.any(AbortSignal)
    });
  });

  it("makes no request for a draft", () => {
    const { result } = renderHook(() =>
      usePublicationSidecars(undefined, undefined)
    );

    expect(result.current).toEqual([]);
    expect(resolveSidecarsForVersion).not.toHaveBeenCalled();
  });

  it("aborts the last version's request, quietly, when the version changes", async () => {
    vi.spyOn(console, "error");
    vi.mocked(resolveSidecarsForVersion).mockImplementation(
      pendingUntilAborted
    );
    const { rerender } = renderOnVersion(1);

    rerender({ version: 2 });

    const [[first], [second]] = vi.mocked(resolveSidecarsForVersion).mock.calls;
    expect(first?.signal?.aborted).toBe(true);
    expect(second?.signal?.aborted).toBe(false);
    await flushPromiseCallbacks();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("shows none, not the last version's, until this version's arrive", async () => {
    const v1 = [makeSidecar("n1", 1)];
    const v2 = [makeSidecar("n2", 2)];
    let resolveV2!: (sidecars: ResolvedSidecar[]) => void;
    vi.mocked(resolveSidecarsForVersion).mockImplementation(
      ({ versionNumber }) =>
        versionNumber === 1
          ? Promise.resolve(v1)
          : new Promise((resolve) => {
              resolveV2 = resolve;
            })
    );
    const { result, rerender } = renderOnVersion(1);
    await waitFor(() => expect(result.current).toBe(v1));

    rerender({ version: 2 });

    expect(result.current).toEqual([]);
    resolveV2(v2);
    await waitFor(() => expect(result.current).toBe(v2));
  });

  it("shows none, not the first visit's, on returning to a version", async () => {
    const requests = answerRequestsByHand();
    const firstVisit = [makeSidecar("n1", 1)];
    const { result, rerender } = renderOnVersion(1);
    requests[0]!.answer(firstVisit);
    await waitFor(() => expect(result.current).toBe(firstVisit));

    rerender({ version: 2 });
    rerender({ version: 1 });

    expect(result.current).toEqual([]);
    const secondVisit = [makeSidecar("n1", 1)];
    requests[2]!.answer(secondVisit);
    await waitFor(() => expect(result.current).toBe(secondVisit));
  });

  it("ignores the last version's answer when it arrives after this one's", async () => {
    const requests = answerRequestsByHand();
    const { result, rerender } = renderOnVersion(1);
    rerender({ version: 2 });
    const v2 = [makeSidecar("n2", 2)];
    requests[1]!.answer(v2);
    await waitFor(() => expect(result.current).toBe(v2));

    await act(async () => requests[0]!.answer([makeSidecar("n1", 1)]));

    expect(result.current).toBe(v2);
  });

  it("ignores the last version's answer landing before its cleanup runs", () => {
    const answers = answerRequestsSynchronously();
    function SidecarIds({ version }: { version: number }) {
      const ids = usePublicationSidecars(PUB, version).map(({ id }) => id);
      // Layout effects run after v2 commits, before v1's cleanup aborts.
      useLayoutEffect(() => {
        if (version === 2) answers[0]!([makeSidecar("n1", 1)]);
      }, [version]);
      return <p>{ids.join(",") || "none"}</p>;
    }
    const { rerender } = render(<SidecarIds version={1} />);

    rerender(<SidecarIds version={2} />);

    expect(screen.getByText("none")).toBeTruthy();
  });

  it("aborts its request, quietly, on unmount", async () => {
    vi.spyOn(console, "error");
    vi.mocked(resolveSidecarsForVersion).mockImplementation(
      pendingUntilAborted
    );
    const { unmount } = renderOnVersion(1);

    unmount();

    const [[request]] = vi.mocked(resolveSidecarsForVersion).mock.calls;
    expect(request?.signal?.aborted).toBe(true);
    await flushPromiseCallbacks();
    expect(console.error).not.toHaveBeenCalled();
  });

  it("logs a failure that isn't an abort", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const error = new Error("boom");
    vi.mocked(resolveSidecarsForVersion).mockRejectedValue(error);

    const { result } = renderOnVersion(2);

    await waitFor(() =>
      expect(console.error).toHaveBeenCalledExactlyOnceWith(
        "Failed to load the publication's sidecars",
        error
      )
    );
    expect(result.current).toEqual([]);
  });

  it("makes no request and renders no sidecar on the server", () => {
    vi.mocked(resolveSidecarsForVersion).mockResolvedValue([
      makeSidecar("n1", 2)
    ]);
    function SidecarIds() {
      const ids = usePublicationSidecars(PUB, 2).map((sidecar) => sidecar.id);
      return <p>{ids.join(",") || "none"}</p>;
    }

    const html = renderToString(<SidecarIds />);

    expect(html).toBe("<p>none</p>");
    expect(resolveSidecarsForVersion).not.toHaveBeenCalled();
  });
});
