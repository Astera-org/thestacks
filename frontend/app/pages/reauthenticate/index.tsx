import AuthCardShell from "@/components/auth/AuthCardShell";
import ReauthForm from "@/components/auth/ReauthForm";
import Button from "@/components/stacks-ui/Button";
import useAppNavigate from "@/hooks/useAppNavigate";
import { useAuth } from "@/hooks/useAuth";
import { withAuthRedirect } from "@/lib/navigation";
import { AlertTriangle, Loader2 } from "lucide-react";
import { useEffect } from "react";
import { useLocation } from "react-router";

export function meta() {
  return [
    { title: "Confirm it's you | The Stacks" },
    { name: "robots", content: "noindex" }
  ];
}

export default function ReauthenticatePage() {
  const { user, isPending, profileError, retryProfile } = useAuth();
  const navigate = useAppNavigate();
  const location = useLocation();

  // A profile error still means there's a session, so don't send them to login.
  const signedOut = !isPending && !user && !profileError;

  // Signed-out users log in normally instead, keeping the page that asked for
  // reauthentication as where to land afterwards.
  useEffect(() => {
    if (signedOut) {
      navigate("/login", { replace: true, state: withAuthRedirect(location) });
    }
  }, [signedOut, navigate, location]);

  if (profileError && !user) {
    return (
      <AuthCardShell>
        <div
          role="alert"
          className="flex flex-col items-center gap-6 text-center"
        >
          <AlertTriangle aria-hidden className="stroke-error-900 size-10" />
          <div className="space-y-1">
            <h1 className="text-carbon-700 text-body-50 font-sans font-semibold">
              We couldn't load your account
            </h1>
            <p className="text-fg-muted text-body-20 font-sans">
              Check your connection and try again.
            </p>
          </div>
        </div>
        <Button
          className="mt-8 w-full"
          pill={false}
          size="lg"
          onClick={retryProfile}
        >
          Try again
        </Button>
      </AuthCardShell>
    );
  }

  return (
    <AuthCardShell>
      {user ? (
        <ReauthForm user={user} />
      ) : (
        <div className="flex justify-center py-6">
          <Loader2
            aria-label="Loading"
            className="text-fg-muted size-6 animate-spin"
          />
        </div>
      )}
    </AuthCardShell>
  );
}
