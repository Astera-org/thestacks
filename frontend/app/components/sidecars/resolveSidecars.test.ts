// @vitest-environment node
import {
  defineSidecarHandler,
  type ResolvedSidecar,
  type SidecarSlotName
} from "@/components/sidecars/handler";
import type { PublicationSidecarSummaryV1 } from "@/types/v1";
import { lazy } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  resolveSidecarsForVersion,
  selectBodySidecar
} from "./resolveSidecars";

const PUB = "01ARZ3NDEKTSV4RRFFQ69G5FAV";
const PATH = `/api/v1/publications/id/${PUB}/sidecars`;
const BASE = `http://localhost${PATH}`;

// The browser client looks up the global fetch per request, so stubbing it is
// enough.
const fetchMock = vi.fn<(request: Request) => Promise<Response>>();

const Component = lazy(() => Promise.resolve({ default: () => null }));

const banner = defineSidecarHandler({
  type: "org.example.banner",
  slot: "page-overlay",
  scope: "version",
  schema: z.object({ label: z.string() }),
  Component
});

const notes = defineSidecarHandler({
  type: "org.example.notes",
  slot: "after-body",
  scope: "publication",
  schema: z.object({ text: z.string() }),
  Component
});

const handlers = [banner, notes];

function makeSidecarSummary(
  id: string,
  type: string,
  versionNumber: number
): PublicationSidecarSummaryV1 {
  return {
    id,
    type,
    versionNumber,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z"
  };
}

function asJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

/**
 * Serves the listing and each sidecar's `data`, as listed unless `changed`
 * says otherwise. A sidecar with no entry in `data` answers 500, and one whose
 * `data` is `null` answers an empty 204.
 */
function mockSidecarApi(
  summaries: PublicationSidecarSummaryV1[],
  data: Record<string, unknown>,
  changed: Record<string, Partial<PublicationSidecarSummaryV1>> = {}
) {
  fetchMock.mockImplementation((request) => {
    const { pathname } = new URL(request.url);
    if (pathname === PATH) {
      return Promise.resolve(
        asJsonResponse(200, {
          items: summaries,
          pagination: { total: summaries.length, page: 1, perPage: 100 }
        })
      );
    }
    const found = summaries.find((s) => pathname === `${PATH}/${s.id}`);
    if (!found)
      return Promise.resolve(asJsonResponse(404, { error: "not found" }));
    if (!(found.id in data)) {
      return Promise.resolve(asJsonResponse(500, { error: "boom" }));
    }
    if (data[found.id] === null) {
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    return Promise.resolve(
      asJsonResponse(200, {
        ...found,
        ...changed[found.id],
        data: data[found.id]
      })
    );
  });
}

function makeResolvedSidecars(versionNumber = 2, signal?: AbortSignal) {
  return resolveSidecarsForVersion({
    publicationId: PUB,
    versionNumber,
    handlers,
    signal
  });
}

function requestedUrls(): string[] {
  return fetchMock.mock.calls.map(([request]) => request.url);
}

beforeEach(() => vi.stubGlobal("fetch", fetchMock));

afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  vi.restoreAllMocks();
});

describe("resolveSidecarsForVersion", () => {
  it("returns handled sidecars with their parsed data and handler", async () => {
    mockSidecarApi([makeSidecarSummary("n1", "org.example.notes/v1", 1)], {
      n1: { text: "Hello", extra: true }
    });

    expect(await makeResolvedSidecars()).toEqual([
      {
        ...makeSidecarSummary("n1", "org.example.notes/v1", 1),
        data: { text: "Hello" },
        handler: notes
      }
    ]);
    expect(requestedUrls()[0]).toBe(`${BASE}?perPage=100`);
  });

  it("keeps a version-scoped sidecar only on its own version", async () => {
    const summaries = [
      makeSidecarSummary("b1", "org.example.banner", 1),
      makeSidecarSummary("b2", "org.example.banner", 2),
      makeSidecarSummary("n1", "org.example.notes", 1)
    ];
    mockSidecarApi(summaries, {
      b1: { label: "one" },
      b2: { label: "two" },
      n1: { text: "notes" }
    });

    const ids = (await makeResolvedSidecars(2)).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["b2", "n1"]);
    expect(requestedUrls()).not.toContain(`${BASE}/b1`);
  });

  it("skips sidecars with no handler without fetching them", async () => {
    mockSidecarApi([makeSidecarSummary("x1", "org.example.unknown", 2)], {
      x1: {}
    });

    expect(await makeResolvedSidecars()).toEqual([]);
    expect(requestedUrls()).toEqual([`${BASE}?perPage=100`]);
  });

  it.each([
    [
      "version",
      makeSidecarSummary("b2", "org.example.banner", 2),
      { versionNumber: 1 }
    ],
    [
      "type",
      makeSidecarSummary("n2", "org.example.notes", 2),
      { type: "org.example.banner" }
    ]
  ])(
    "silently drops a sidecar that changed %s since it was listed",
    async (_, listed, change) => {
      vi.spyOn(console, "error");
      // Valid for both schemas, so only the re-check can drop it.
      const data = { [listed.id]: { label: "x", text: "x" } };
      mockSidecarApi([listed], data, { [listed.id]: change });

      expect(await makeResolvedSidecars(2)).toEqual([]);
      expect(console.error).not.toHaveBeenCalled();
    }
  );

  it("drops and logs a sidecar that comes back empty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSidecarApi(
      [
        makeSidecarSummary("n1", "org.example.notes", 2),
        makeSidecarSummary("n2", "org.example.notes", 2)
      ],
      { n1: null, n2: { text: "ok" } }
    );

    const ids = (await makeResolvedSidecars()).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["n2"]);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "Sidecar n1 came back empty"
    );
  });

  it("parses data with an async schema", async () => {
    const checked = defineSidecarHandler({
      ...notes,
      schema: notes.schema.refine(async ({ text }) => text.length > 0)
    });
    mockSidecarApi([makeSidecarSummary("n1", "org.example.notes", 2)], {
      n1: { text: "ok" }
    });

    const sidecars = await resolveSidecarsForVersion({
      publicationId: PUB,
      versionNumber: 2,
      handlers: [checked]
    });

    expect(sidecars.map((sidecar) => sidecar.data)).toEqual([{ text: "ok" }]);
  });

  it("drops and logs a sidecar that comes back with another id", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSidecarApi(
      [
        makeSidecarSummary("n1", "org.example.notes", 2),
        makeSidecarSummary("n2", "org.example.notes", 2)
      ],
      { n1: { text: "ok" }, n2: { text: "ok" } },
      { n1: { id: "n9" } }
    );

    const ids = (await makeResolvedSidecars()).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["n2"]);
    expect(console.error).toHaveBeenCalledExactlyOnceWith(
      "Sidecar n1 came back as n9"
    );
  });

  it("drops and logs a sidecar whose data fails its schema", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSidecarApi(
      [
        makeSidecarSummary("n1", "org.example.notes", 2),
        makeSidecarSummary("n2", "org.example.notes", 2)
      ],
      { n1: { text: 42 }, n2: { text: "ok" } }
    );

    const ids = (await makeResolvedSidecars()).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["n2"]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("drops a sidecar whose fetch fails and keeps the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mockSidecarApi(
      [
        makeSidecarSummary("n1", "org.example.notes", 2),
        makeSidecarSummary("n2", "org.example.notes", 2)
      ],
      { n2: { text: "ok" } }
    );

    const ids = (await makeResolvedSidecars()).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["n2"]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("makes no request when no handler is registered", async () => {
    const sidecars = await resolveSidecarsForVersion({
      publicationId: PUB,
      versionNumber: 2,
      handlers: []
    });

    expect(sidecars).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives no sidecars when the listing fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(asJsonResponse(500, { error: "boom" }));

    expect(await makeResolvedSidecars()).toEqual([]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("gives no sidecars when the listing's items are not an array", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(asJsonResponse(200, { items: {} }));

    expect(await makeResolvedSidecars()).toEqual([]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("drops a malformed listing entry and keeps the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const n2 = makeSidecarSummary("n2", "org.example.notes", 2);
    fetchMock.mockImplementation(({ url }) =>
      Promise.resolve(
        url === `${BASE}/n2`
          ? asJsonResponse(200, { ...n2, data: { text: "ok" } })
          : asJsonResponse(200, { items: [null, n2] })
      )
    );

    const ids = (await makeResolvedSidecars()).map((sidecar) => sidecar.id);

    expect(ids).toEqual(["n2"]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("gives no sidecars when the listing comes back empty", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));

    expect(await makeResolvedSidecars()).toEqual([]);
    expect(console.error).toHaveBeenCalledOnce();
  });

  it("gives no sidecars, quietly, when the publication has none", async () => {
    vi.spyOn(console, "error");
    mockSidecarApi([], {});

    expect(await makeResolvedSidecars()).toEqual([]);
    expect(requestedUrls()).toEqual([`${BASE}?perPage=100`]);
    expect(console.error).not.toHaveBeenCalled();
  });

  it.each([
    ["the listing", PATH, 1],
    ["a sidecar", `${PATH}/n1`, 2]
  ])(
    "forwards its signal, and rejects quietly when aborted during %s",
    async (_, hungPath, requests) => {
      vi.spyOn(console, "error");
      const n1 = makeSidecarSummary("n1", "org.example.notes", 2);
      fetchMock.mockImplementation((request) =>
        new URL(request.url).pathname === hungPath
          ? new Promise((_, reject) =>
              request.signal.addEventListener("abort", () =>
                reject(request.signal.reason)
              )
            )
          : Promise.resolve(asJsonResponse(200, { items: [n1] }))
      );
      const controller = new AbortController();
      const sidecars = makeResolvedSidecars(2, controller.signal);
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(requests));

      controller.abort();

      await expect(sidecars).rejects.toMatchObject({ name: "AbortError" });
      expect(fetchMock.mock.calls.every(([r]) => r.signal.aborted)).toBe(true);
      expect(console.error).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["an empty body", () => new Response(null, { status: 204 })],
    ["no sidecars", () => asJsonResponse(200, { items: [] })]
  ])(
    "rejects with the signal's reason when aborted as a listing of %s arrives",
    async (_, listing) => {
      vi.spyOn(console, "error");
      const controller = new AbortController();
      const reason = new Error("left the page");
      fetchMock.mockImplementation(() => {
        controller.abort(reason);
        return Promise.resolve(listing());
      });

      await expect(makeResolvedSidecars(2, controller.signal)).rejects.toBe(
        reason
      );
      expect(console.error).not.toHaveBeenCalled();
    }
  );

  it.each([
    ["is still running", undefined],
    ["throws after the abort", false],
    ["passes after the abort", true]
  ])(
    "rejects with the signal's reason when a refinement %s",
    async (_, passesAfterAbort) => {
      vi.spyOn(console, "error");
      const controller = new AbortController();
      const reason = new Error("left the page");
      let refinementStarted!: () => void;
      const started = new Promise<void>((resolve) => {
        refinementStarted = resolve;
      });
      let releaseRefinement!: () => void;
      const released = new Promise<void>((resolve) => {
        releaseRefinement = resolve;
      });
      const slow = defineSidecarHandler({
        ...notes,
        schema: notes.schema.refine(async () => {
          refinementStarted();
          await released;
          if (!passesAfterAbort) throw new Error("refinement failed");
          return true;
        })
      });
      mockSidecarApi([makeSidecarSummary("n1", "org.example.notes", 2)], {
        n1: { text: "ok" }
      });
      const sidecars = resolveSidecarsForVersion({
        publicationId: PUB,
        versionNumber: 2,
        handlers: [slow],
        signal: controller.signal
      });
      await started;

      controller.abort(reason);

      await expect(sidecars).rejects.toBe(reason);
      if (passesAfterAbort !== undefined) {
        releaseRefinement();
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      expect(console.error).not.toHaveBeenCalled();
    }
  );

  it("rejects without a request when already aborted", async () => {
    await expect(
      makeResolvedSidecars(2, AbortSignal.abort())
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

function asResolvedSidecar(id: string, slot: SidecarSlotName): ResolvedSidecar {
  return {
    ...makeSidecarSummary(id, "org.example.body", 2),
    data: {},
    handler: defineSidecarHandler({
      type: "org.example.body",
      slot,
      scope: "publication",
      schema: z.unknown(),
      Component
    })
  };
}

describe("selectBodySidecar", () => {
  const otherBody = asResolvedSidecar("r0", "replace-body");
  const body = asResolvedSidecar("r1", "replace-body");
  const overlay = asResolvedSidecar("o1", "page-overlay");
  // Another body first, so returning the first replace-body sidecar fails.
  const sidecars = [otherBody, body, overlay];

  it("selects the replace-body sidecar ?body= names", () => {
    expect(selectBodySidecar(sidecars, "r1")).toBe(body);
  });

  it.each([
    ["no param", null],
    ["?body=original", "original"],
    ["an unknown id", "gone"],
    ["a sidecar in another slot", "o1"]
  ])("selects the original body for %s", (_, requested) => {
    expect(selectBodySidecar(sidecars, requested)).toBeNull();
  });
});
