import { isForbidden } from "@/api/errors";
import { getUserSessions, revokeUserSession } from "@/apiv1/users";
import { SpinnerIcon } from "@/components/icons";
import PlatformIcon, {
  PlatformIconName
} from "@/components/icons/PlatformIcon";
import Button from "@/components/stacks-ui/Button";
import useAppNavigate from "@/hooks/useAppNavigate";
import { useAuth } from "@/hooks/useAuth";
import { withAuthRedirect } from "@/lib/navigation";
import { cn } from "@/lib/utils";
import { UserSessionV1 } from "@/types/v1";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import { useLocation } from "react-router";
import { toast } from "sonner";
import { TimeFromNow } from "../TimeFromNow";

// Matched in order against the lowercased name from the UA parser, so more
// specific names (Ubuntu, Edge) come before the ones they'd also match.
const OS_ICONS: [string, PlatformIconName][] = [
  ["windows", "windows"],
  ["mac", "apple"],
  ["ios", "apple"],
  ["android", "android"],
  ["ubuntu", "ubuntu"],
  ["linux", "linux"]
];

const BROWSER_ICONS: [string, PlatformIconName][] = [
  ["edge", "edge"],
  ["opera", "opera"],
  ["brave", "brave"],
  ["firefox", "firefox"],
  ["chrom", "chrome"],
  ["safari", "safari"]
];

function matchIcon(
  name: string | undefined,
  table: [string, PlatformIconName][]
) {
  if (!name) return undefined;
  const lower = name.toLowerCase();
  return table.find(([needle]) => lower.includes(needle))?.[1];
}

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function describeDevice(session: UserSessionV1) {
  // Defaults come from the session's own variant, since metadata can be null.
  const isCli = session.variant === "cli";
  let primaryIcon: PlatformIconName = isCli ? "terminal" : "globe";
  let title = isCli ? "Command line" : "Web browser";
  // CLI sessions have no device model, so show the CPU architecture instead.
  // osVersion is left out: on macOS it's the Darwin release (25.x), which
  // would read as the wrong macOS version.
  let hardware: string | undefined = undefined;
  let hostname: string | undefined | null = undefined;
  let os: string | undefined = undefined;
  let version: string | undefined = undefined;

  if (session.metadata?.variant === "cli") {
    const {
      arch,
      hostname: cliHostname,
      os: cliOs,
      cliVersion,
      nodeVersion
    } = session.metadata;
    os = cliOs;
    hardware = arch;
    hostname = cliHostname;
    if (hostname) {
      title = hostname;
    }
    const nodeVersionText = nodeVersion ? ` · Node ${nodeVersion}` : "";
    version = cliVersion ? `CLI v${cliVersion}${nodeVersionText}` : undefined;
  } else if (session.metadata?.variant === "web") {
    const { browser, deviceModel, deviceType, os: webOs } = session.metadata;
    os = webOs;

    const iconMatch = matchIcon(browser, BROWSER_ICONS);
    if (iconMatch) {
      primaryIcon = iconMatch;
    }

    if (browser) {
      title = browser;
    }
    hardware = deviceModel ?? (deviceType && capitalize(deviceType));
  }

  return {
    primaryIcon,
    title,
    monoTitle: isCli && !!hostname,
    version,
    details: [os, hardware].filter(Boolean).join(" · "),
    osIcon: matchIcon(os, OS_ICONS)
  };
}

/** Small hairline label next to a session's name. */
function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="border-border-strong text-fg-muted text-caption-10 rounded-full border px-2 py-0.5 font-mono">
      {children}
    </span>
  );
}

/**
 * A line of metadata. Items stack on narrow screens; from `sm` up they sit
 * inline with a dot between them. Each item is kept whole and the dot leads
 * the next item, so a wrap never leaves a dot dangling at a line's end.
 * `reverseWhenStacked` lists the items bottom-up on narrow screens.
 */
function MetaLine({
  children,
  reverseWhenStacked = false
}: {
  children: React.ReactNode;
  reverseWhenStacked?: boolean;
}) {
  return (
    <p
      className={cn(
        "text-body-20 text-fg-subtle flex sm:flex-row sm:flex-wrap sm:gap-x-1 sm:[&>*]:whitespace-nowrap sm:[&>*+*]:before:mr-1 sm:[&>*+*]:before:content-['·']",
        reverseWhenStacked ? "flex-col-reverse" : "flex-col"
      )}
    >
      {children}
    </p>
  );
}

interface SessionRowProps {
  session: UserSessionV1;
  isRevoked: boolean;
  isRevoking: boolean;
  onRevoke: () => void;
  onLogOut: () => void;
}

function SessionRow({
  session,
  isRevoked,
  isRevoking,
  onRevoke,
  onLogOut
}: SessionRowProps) {
  const { primaryIcon, title, monoTitle, version, details, osIcon } =
    describeDevice(session);
  const { city, country } = session.metadata ?? {};
  const place =
    [city, country].filter(Boolean).join(", ") || "Unknown location";

  return (
    <li className="border-gray-blue-100 flex items-start gap-4 border-t pt-4">
      <div
        className={cn(
          "flex min-w-0 flex-1 items-start gap-3",
          isRevoked && "opacity-60"
        )}
      >
        <PlatformIcon
          name={primaryIcon}
          className="text-fg-strong mt-1 size-5 shrink-0"
        />
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <p
              className={cn(
                "text-body-40 text-fg-strong font-medium break-all",
                monoTitle ? "font-mono" : "font-sans"
              )}
            >
              {title}
            </p>
            {version && <Tag>{version}</Tag>}
            {session.currentSession && <Tag>This device</Tag>}
            {isRevoked && <Tag>Revoked</Tag>}
          </div>
          {details && (
            <p className="text-body-20 text-fg-subtle flex items-center gap-1.5">
              {osIcon && (
                <PlatformIcon name={osIcon} className="size-3 shrink-0" />
              )}
              {details}
            </p>
          )}
          <MetaLine>
            <span>{place}</span>
            {session.ipAddress && (
              <span className="font-mono break-all">{session.ipAddress}</span>
            )}
          </MetaLine>
          {!isRevoked && (
            <MetaLine reverseWhenStacked>
              <span className="font-semibold">
                Expires {formatDate(session.expiresAt)}
              </span>
              <span>Signed in {formatDate(session.createdAt)}</span>
              {!session.currentSession && (
                <span title={new Date(session.updatedAt).toLocaleString()}>
                  Active <TimeFromNow date={session.updatedAt} lower />
                </span>
              )}
            </MetaLine>
          )}
        </div>
      </div>

      {!isRevoked && (
        <Button
          size="sm"
          intent="outline"
          className="shrink-0"
          disabled={isRevoking}
          onClick={session.currentSession ? onLogOut : onRevoke}
        >
          {session.currentSession
            ? "Log out"
            : isRevoking
              ? "Revoking…"
              : "Revoke"}
        </Button>
      )}
    </li>
  );
}

// Current session first, then most recently active.
function compareSessions(a: UserSessionV1, b: UserSessionV1) {
  if (a.currentSession !== b.currentSession) return a.currentSession ? -1 : 1;
  return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
}

export default function SettingsSessions() {
  const { user, logout } = useAuth();
  const navigate = useAppNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  // Revoked sessions drop out of the server's list on refetch; keep a copy so
  // they stay in the table (marked revoked) until the page is left.
  const [revoked, setRevoked] = useState<Map<string, UserSessionV1>>(new Map());
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const redirectToReauth = useCallback(() => {
    navigate("/reauthenticate", { state: withAuthRedirect(location) });
  }, [navigate, location]);

  const { data, isPending, isError, error, refetch } = useQuery({
    queryKey: ["user_sessions", user?.id],
    queryFn: async () => {
      try {
        return await getUserSessions();
      } catch (e) {
        if (isForbidden(e)) redirectToReauth();
        throw e;
      }
    },
    // Retrying a 403 only delays the reauth redirect.
    retry: (failureCount, e) => !isForbidden(e) && failureCount < 3,
    enabled: !!user
  });

  const { mutate: revokeSession } = useMutation({
    mutationFn: (session: UserSessionV1) => revokeUserSession(session.id),
    onMutate: (session) =>
      setPendingIds((prev) => new Set(prev).add(session.id)),
    onSuccess: (_, session) => {
      setRevoked((prev) => new Map(prev).set(session.id, session));
      return queryClient.invalidateQueries({ queryKey: ["user_sessions"] });
    },
    onError: (e) => {
      if (isForbidden(e)) {
        redirectToReauth();
        return;
      }
      toast.error(
        e instanceof Error ? e.message : "Couldn't revoke that session."
      );
    },
    onSettled: (_, __, session) =>
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(session.id);
        return next;
      })
  });

  const rows = useMemo(() => {
    const live = (data?.items ?? []).filter((s) => !revoked.has(s.id));
    return [...live, ...revoked.values()].sort(compareSessions);
  }, [data, revoked]);

  const handleLogOut = useCallback(async () => {
    try {
      // AuthProvider's logout calls the logout API itself.
      await logout();
    } finally {
      window.location.replace("/");
    }
  }, [logout]);

  if (isPending) {
    return (
      <div
        role="status"
        className="bg-surface flex items-center justify-center rounded-lg p-8"
      >
        <SpinnerIcon className="size-5 animate-spin" />
        <span className="sr-only">Loading sessions</span>
      </div>
    );
  }

  if (isError && rows.length === 0) {
    return (
      <SessionsShell>
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-body-20 text-fg-subtle" role="alert">
            {isForbidden(error)
              ? "Redirecting you to confirm your password…"
              : `Couldn't load your sessions. ${error.message}`}
          </p>
          {!isForbidden(error) && (
            <Button size="sm" intent="outline" onClick={() => refetch()}>
              Try again
            </Button>
          )}
        </div>
      </SessionsShell>
    );
  }

  if (rows.length === 0) {
    return (
      <SessionsShell>
        <p className="text-body-20 text-fg-subtle">No active sessions.</p>
      </SessionsShell>
    );
  }

  return (
    <SessionsShell>
      <ul className="space-y-4">
        {rows.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            isRevoked={revoked.has(session.id)}
            isRevoking={pendingIds.has(session.id)}
            onRevoke={() => revokeSession(session)}
            onLogOut={handleLogOut}
          />
        ))}
      </ul>
    </SessionsShell>
  );
}

function SessionsShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-surface space-y-4 rounded-lg p-6 md:p-10">
      <p className="text-body-20 text-fg-muted">
        Browsers and devices that are signed in to your account. Revoke any you
        no longer use or don't recognize.
      </p>
      {children}
    </div>
  );
}
