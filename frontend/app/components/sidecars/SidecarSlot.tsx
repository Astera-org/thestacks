import BodyPlaceholder from "@/components/publication/BodyPlaceholder";
import HashTarget from "@/components/publication/HashTarget";
import type {
  ResolvedSidecar,
  SidecarActions,
  SidecarSlotName
} from "@/components/sidecars/handler";
import { selectBodySidecar } from "@/components/sidecars/resolveSidecars";
import Select from "@/components/stacks-ui/Select";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import type { Heading, Publication } from "@/types";
import { useMeasure } from "@uidotdev/usehooks";
import {
  Component,
  createContext,
  Suspense,
  use,
  useCallback,
  useId,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { createPortal } from "react-dom";
import { useSearchParams } from "react-router";
import invariant from "tiny-invariant";

/** The `?body=` value that asks for the publication's own body. */
export const ORIGINAL_BODY = "original";

/** Which sidecars render, and which body the reader sees. */
interface SidecarBodyState {
  /** The publication's resolved sidecars. */
  sidecars: readonly ResolvedSidecar[];
  /** The selector's choices: the original, then each usable body sidecar. */
  bodyOptions: { value: string; label: string }[];
  /** The `replace-body` sidecar shown in place of the body, if any. */
  selectedBody: ResolvedSidecar | null;
  /** The version on screen, as passed to `useSidecarBody`. */
  versionKey: string;
  /** Called with a body's `sidecarKey` when it fails, to show the original. */
  onBodyFailed: (key: string) => void;
}

interface SidecarsContextValue extends SidecarBodyState {
  publication: Publication;
  actions: SidecarActions;
}

/** A sidecar revision on one version, so a failure there doesn't carry over. */
function sidecarKey(versionKey: string, sidecar: ResolvedSidecar): string {
  return `${versionKey}/${sidecar.id}/${sidecar.updatedAt}`;
}

/**
 * The body `?body=` asks for, shared by the page, slots and selector so they
 * agree. A body that fails to load or render falls back to the original.
 */
export function useSidecarBody(
  sidecars: readonly ResolvedSidecar[],
  /** The version on screen: its publication's ULID and version number. */
  versionKey: string
): SidecarBodyState {
  const [searchParams] = useSearchParams();
  const [failedKeys, setFailedKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const onBodyFailed = useCallback(
    (key: string) => setFailedKeys((keys) => new Set(keys).add(key)),
    []
  );
  const hasFailed = (sidecar: ResolvedSidecar) =>
    failedKeys.has(sidecarKey(versionKey, sidecar));
  // Built once per change, not per render: a label can be costly or log.
  const bodyOptions = useMemo(() => {
    const bodies = sidecars.filter(
      (sidecar) =>
        sidecar.handler.slot === "replace-body" &&
        !failedKeys.has(sidecarKey(versionKey, sidecar))
    );
    if (bodies.length === 0) return [];
    return [
      { value: ORIGINAL_BODY, label: "Original" },
      ...bodies.map((sidecar) => ({
        value: sidecar.id,
        label: optionLabel(sidecar)
      }))
    ];
  }, [sidecars, failedKeys, versionKey]);

  const requested = selectBodySidecar(sidecars, searchParams.get("body"));
  return {
    sidecars,
    bodyOptions,
    selectedBody: requested && !hasFailed(requested) ? requested : null,
    versionKey,
    onBodyFailed
  };
}

const SidecarsContext = createContext<SidecarsContextValue | null>(null);

/** The publication's resolved sidecars, for the slots on its page. */
export function SidecarsProvider({
  children,
  ...value
}: SidecarsContextValue & { children: ReactNode }) {
  return <SidecarsContext value={value}>{children}</SidecarsContext>;
}

function useSidecars(): SidecarsContextValue {
  const value = use(SidecarsContext);
  invariant(value, "useSidecars must be used inside a SidecarsProvider");
  return value;
}

interface SidecarSlotProps {
  name: SidecarSlotName;
  /** `replace-body` only: the original body, when no sidecar body shows. */
  fallback?: ReactNode;
}

/**
 * One slot's sidecars, each isolated so a failing one leaves the rest alone.
 * `replace-body` shows the selected sidecar, or `fallback`.
 */
export function SidecarSlot({ name, fallback = null }: SidecarSlotProps) {
  const { sidecars, selectedBody, versionKey, onBodyFailed } = useSidecars();

  if (name === "replace-body") {
    if (!selectedBody) return fallback;
    const key = sidecarKey(versionKey, selectedBody);
    return (
      <SidecarView
        key={key}
        sidecar={selectedBody}
        fallback={fallback}
        loading={<BodyPlaceholder />}
        onError={() => onBodyFailed(key)}
      >
        {/* Mounts with the lazy code, once a deep link's target exists. */}
        <HashTarget />
      </SidecarView>
    );
  }

  const inSlot = sidecars.filter((sidecar) => sidecar.handler.slot === name);
  if (inSlot.length === 0) return null;
  const views = inSlot.map((sidecar) => (
    <SidecarView key={sidecarKey(versionKey, sidecar)} sidecar={sidecar} />
  ));
  if (name === "page-overlay") return <PageOverlay>{views}</PageOverlay>;
  // Hidden when every sidecar fails or renders nothing, so it adds no gap.
  return (
    <div className="flex flex-col gap-4 empty:hidden print:hidden">{views}</div>
  );
}

interface SidecarViewProps {
  sidecar: ResolvedSidecar;
  fallback?: ReactNode;
  loading?: ReactNode;
  onError?: () => void;
  /** Rendered after the sidecar, once its code has loaded. */
  children?: ReactNode;
}

function SidecarView({
  sidecar,
  fallback = null,
  loading = null,
  onError,
  children
}: SidecarViewProps) {
  const { publication, actions } = useSidecars();
  const { Component: SidecarComponent } = sidecar.handler;
  return (
    <SidecarErrorBoundary
      sidecarId={sidecar.id}
      fallback={fallback}
      onError={onError}
    >
      <Suspense fallback={loading}>
        <SidecarComponent
          sidecar={sidecar}
          publication={publication}
          actions={actions}
        />
        {children}
      </Suspense>
    </SidecarErrorBoundary>
  );
}

interface SidecarErrorBoundaryProps {
  sidecarId: string;
  fallback: ReactNode;
  onError?: () => void;
  children: ReactNode;
}

/** Shows `fallback` in place of a sidecar whose code fails to load or render. */
class SidecarErrorBoundary extends Component<
  SidecarErrorBoundaryProps,
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(`Sidecar ${this.props.sidecarId} failed to render`, error);
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/**
 * Fixed to the bottom of the viewport, through a portal, after hydration.
 * Desktop only: on mobile it isn't mounted, so its sidecars' code never loads.
 */
function PageOverlay({ children }: { children: ReactNode }) {
  const isDesktop = useBreakpoint("md");
  if (!isDesktop) return null;
  return <DesktopPageOverlay>{children}</DesktopPageOverlay>;
}

/**
 * The overlay, and a spacer of its height after the footer, so scrolling to
 * the end shows the whole page above it. No height, no spacer: a dismissed
 * banner leaves no gap.
 */
function DesktopPageOverlay({ children }: { children: ReactNode }) {
  const [overlayRef, { height }] = useMeasure<HTMLDivElement>();
  return createPortal(
    <>
      <div
        ref={overlayRef}
        className="fixed inset-x-0 bottom-0 z-150 print:hidden"
      >
        {children}
      </div>
      {/* `body` is a fixed-height flex column, so it mustn't shrink. */}
      {height ? (
        <div aria-hidden className="shrink-0 print:hidden" style={{ height }} />
      ) : null}
    </>,
    document.body
  );
}

/** In UTC, so the server and the browser render the same date. */
const updatedDate = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium",
  timeZone: "UTC"
});

/**
 * The selector's name for a body sidecar. Outside every error boundary, so a
 * throwing `optionLabel` or a bad `updatedAt` gives the bare type.
 */
function optionLabel(sidecar: ResolvedSidecar): string {
  try {
    return (
      sidecar.handler.optionLabel?.(sidecar.data) ??
      `${sidecar.type} (updated ${updatedDate.format(new Date(sidecar.updatedAt))})`
    );
  } catch (error) {
    console.error(`Sidecar ${sidecar.id} has no usable label`, error);
    return sidecar.type;
  }
}

/**
 * The TOC headings for a body sidecar. Outside every error boundary, so a
 * throwing `headings` gives none.
 */
export function sidecarBodyHeadings(sidecar: ResolvedSidecar): Heading[] {
  try {
    return sidecar.handler.headings?.(sidecar.data) ?? [];
  } catch (error) {
    console.error(`Sidecar ${sidecar.id} has no usable headings`, error);
    return [];
  }
}

/**
 * Chooses the original body or a `replace-body` sidecar through `?body=`, so
 * the choice can be linked. Hidden when there are none.
 */
export function SidecarBodySelector() {
  const { bodyOptions, selectedBody } = useSidecars();
  const [, setSearchParams] = useSearchParams();
  const id = useId();

  if (bodyOptions.length === 0) return null;

  return (
    <div className="flex items-center gap-3 print:hidden">
      <label htmlFor={id} className="text-body-20 text-fg-muted shrink-0">
        Showing
      </label>
      <Select
        id={id}
        size="sm"
        options={bodyOptions}
        value={selectedBody?.id ?? ORIGINAL_BODY}
        onValueChange={(body) =>
          setSearchParams(
            (params) => {
              params.set("body", body);
              return params;
            },
            { replace: true, preventScrollReset: true }
          )
        }
      />
    </div>
  );
}
