import { logout as apiLogout } from "@/api/auth";
import { AuthContext } from "@/hooks/useAuth";
import { authClient } from "@/lib/authClient";
import type { loader as rootLoader } from "@/root";
import type { ProfileResult } from "@/server/api.server";
import usePendingVerificationStore from "@/store/pendingVerificationStore";
import { User } from "@/types";
import { ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { useRevalidator, useRouteLoaderData } from "react-router";

export default function AuthProvider({ children }: { children: ReactNode }) {
  // The root loader fetches the full profile on the server with the end-user's
  // cookie, so the first render (SSR included) already knows who is signed in.
  const profile = useRouteLoaderData<typeof rootLoader>("root")?.profile;
  const loaderUser = profile?.user ?? null;
  const loaderUserId = loaderUser ? String(loaderUser.id) : null;
  const revalidator = useRevalidator();

  // Sign-in and sign-out happen through authClient, which updates this
  // session. It is only used to notice those changes, not as user state.
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const sessionUserId = session ? String(session.user.id) : null;

  // Re-run the root loader when the session and the profile disagree. Only
  // once per session change, so a failing profile request can't loop.
  const syncedSessionId = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    if (sessionPending) return;
    if (sessionUserId === loaderUserId) {
      syncedSessionId.current = sessionUserId;
      return;
    }
    if (syncedSessionId.current === sessionUserId) return;
    syncedSessionId.current = sessionUserId;
    revalidator.revalidate();
  }, [sessionPending, sessionUserId, loaderUserId, revalidator]);

  // The backend rejected the session cookie; clear it. A session that changed
  // after the profile was loaded (e.g. signing in on this page) is newer than
  // the profile's verdict, so wait for the loader to re-run before acting on
  // it: otherwise a sign-in on a page loaded signed out would be undone.
  const lastSessionId = useRef<string | null | undefined>(undefined);
  const staleProfile = useRef<ProfileResult | undefined>(undefined);
  useEffect(() => {
    if (sessionPending) return;
    const previousSessionId = lastSessionId.current;
    lastSessionId.current = sessionUserId;
    if (
      previousSessionId !== undefined &&
      previousSessionId !== sessionUserId
    ) {
      staleProfile.current = profile;
    }
    if (!profile?.unauthorized || !sessionUserId) return;
    if (profile === staleProfile.current) return;
    authClient.signOut();
  }, [sessionPending, sessionUserId, profile]);

  // A sign-up waiting for verification no longer applies once someone signs
  // in (by any method) or out.
  useEffect(() => {
    usePendingVerificationStore.getState().clear();
  }, [loaderUserId]);

  // Profile edits show immediately (so the Navbar reflects a new name or
  // avatar) and are replaced by the loader's data once it has re-run.
  const [editedUser, setEditedUser] = useState<User | null>(null);
  useEffect(() => {
    // safe
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEditedUser(null);
  }, [loaderUser]);

  const logout = useCallback(async () => {
    await apiLogout();
    revalidator.revalidate();
  }, [revalidator]);

  const setUser = useCallback(
    (updatedUser: User) => {
      setEditedUser(updatedUser);
      revalidator.revalidate();
    },
    [revalidator]
  );

  const retryProfile = useCallback(() => {
    revalidator.revalidate();
  }, [revalidator]);

  const profileError = profile?.error ? new Error(profile.error) : null;
  const isPending =
    revalidator.state === "loading" && sessionUserId !== loaderUserId;

  return (
    <AuthContext.Provider
      value={{
        user: editedUser ?? loaderUser,
        logout,
        setUser,
        isPending,
        profileError,
        retryProfile
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
