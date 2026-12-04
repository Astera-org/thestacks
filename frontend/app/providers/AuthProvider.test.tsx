import { useAuth } from "@/hooks/useAuth";
import type { ProfileResult } from "@/server/api.server";
import type { User } from "@/types";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthProvider from "./AuthProvider";

const mocks = vi.hoisted(() => ({
  profile: undefined as ProfileResult | undefined,
  session: null as { user: { id: string } } | null,
  sessionPending: false,
  // One object, as `useRevalidator` keeps it stable between renders.
  revalidator: { revalidate: vi.fn(), state: "idle" },
  signOut: vi.fn(),
  apiLogout: vi.fn()
}));

vi.mock("react-router", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router")>()),
  useRouteLoaderData: () =>
    mocks.profile ? { profile: mocks.profile } : undefined,
  useRevalidator: () => mocks.revalidator
}));

vi.mock("@/lib/authClient", () => ({
  authClient: {
    useSession: () => ({
      data: mocks.session,
      isPending: mocks.sessionPending
    }),
    signOut: mocks.signOut
  }
}));

vi.mock("@/api/auth", () => ({ logout: mocks.apiLogout }));

const ada = { id: 1, username: "ada" } as User;

function signedIn(user: User | null) {
  mocks.profile = { user, unauthorized: false, error: null };
}

function renderAuth() {
  return renderHook(() => useAuth(), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <AuthProvider>{children}</AuthProvider>
    )
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.profile = undefined;
  mocks.session = null;
  mocks.sessionPending = false;
  mocks.revalidator.state = "idle";
});

describe("AuthProvider", () => {
  it("gives the root loader's user from the first render", () => {
    signedIn(ada);
    mocks.session = { user: { id: "1" } };

    const { result } = renderAuth();

    expect(result.current.user).toBe(ada);
    expect(result.current.isPending).toBe(false);
    expect(result.current.profileError).toBeNull();
    expect(mocks.revalidator.revalidate).not.toHaveBeenCalled();
  });

  it("gives the user before the client session has loaded", () => {
    signedIn(ada);
    mocks.sessionPending = true;

    const { result } = renderAuth();

    expect(result.current.user).toBe(ada);
    expect(mocks.revalidator.revalidate).not.toHaveBeenCalled();
  });

  it("re-runs the root loader once after signing in", () => {
    signedIn(null);
    const { result, rerender } = renderAuth();

    mocks.session = { user: { id: "1" } };
    mocks.revalidator.state = "loading";
    rerender();
    // A failing profile request leaves them out of sync; don't loop.
    rerender();

    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();
    expect(result.current.isPending).toBe(true);
  });

  it("re-runs the root loader after signing out elsewhere", () => {
    signedIn(ada);
    mocks.session = { user: { id: "1" } };
    const { rerender } = renderAuth();

    mocks.session = null;
    rerender();

    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();
  });

  it("signs out a session the backend rejected", () => {
    mocks.profile = { user: null, unauthorized: true, error: null };
    mocks.session = { user: { id: "1" } };

    renderAuth();

    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("keeps a session created after the profile was rejected", () => {
    // The page loaded with a rejected session cookie and no client session.
    mocks.profile = { user: null, unauthorized: true, error: null };
    const { rerender } = renderAuth();

    // Signing in on the page: the profile is stale until the loader re-runs.
    mocks.session = { user: { id: "1" } };
    rerender();
    rerender();

    expect(mocks.signOut).not.toHaveBeenCalled();
    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();
  });

  it("signs out a new session once the re-run loader rejects it too", () => {
    mocks.profile = { user: null, unauthorized: true, error: null };
    const { rerender } = renderAuth();
    mocks.session = { user: { id: "1" } };
    rerender();

    mocks.profile = { user: null, unauthorized: true, error: null };
    rerender();

    expect(mocks.signOut).toHaveBeenCalledOnce();
  });

  it("reports the root loader's profile error", () => {
    mocks.profile = {
      user: null,
      unauthorized: false,
      error: "Failed to load account profile."
    };

    const { result } = renderAuth();

    expect(result.current.profileError?.message).toBe(
      "Failed to load account profile."
    );
  });

  it("shows a profile edit until the root loader has re-run", () => {
    signedIn(ada);
    mocks.session = { user: { id: "1" } };
    const { result, rerender } = renderAuth();
    const edited = { ...ada, first_name: "Ada" };

    act(() => result.current.setUser(edited));

    expect(result.current.user).toBe(edited);
    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();

    const reloaded = { ...edited };
    signedIn(reloaded);
    rerender();

    expect(result.current.user).toBe(reloaded);
  });

  it("re-runs the root loader after logging out", async () => {
    signedIn(ada);
    mocks.session = { user: { id: "1" } };
    const { result } = renderAuth();

    await act(() => result.current.logout());

    expect(mocks.apiLogout).toHaveBeenCalledOnce();
    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();
  });

  it("retries the profile by re-running the root loader", () => {
    const { result } = renderAuth();

    act(() => result.current.retryProfile());

    expect(mocks.revalidator.revalidate).toHaveBeenCalledOnce();
  });
});
