import { importFailureOf } from "@/api/errors";
import {
  Alert,
  AlertDescription,
  AlertTitle,
} from "@/components/stacks-ui/Alert";
import Button from "@/components/stacks-ui/Button";
import { ShareWithServiceAccount } from "@/components/stacks-ui/ShareWithServiceAccount";
import { cn } from "@/lib/utils";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { useCallback, useState } from "react";
import FieldError from "./FieldError";

export type UnsharedFile = { key: string; title: string; href: string };

/**
 * One notice for every figure whose Drive file wasn't shared with our service
 * account: the fix is the same for all of them, then a single re-sync.
 */
export default function DriveSharingAlert({
  files,
  onResync,
  resyncDisabled,
  serviceEmail,
}: {
  files: UnsharedFile[];
  /** Re-imports the linked doc, which retries every upload. */
  onResync: () => Promise<void>;
  resyncDisabled: boolean;
  serviceEmail: string;
}) {
  const [isResyncing, setIsResyncing] = useState(false);
  const [resyncError, setResyncError] = useState<string | null>(null);

  const handleResync = useCallback(async () => {
    setIsResyncing(true);
    setResyncError(null);
    try {
      await onResync();
    } catch (e) {
      setResyncError(importFailureOf(e, "Failed to sync document.").message);
    } finally {
      setIsResyncing(false);
    }
  }, [onResync]);

  const isSingle = files.length === 1;

  return (
    <Alert intent="warning">
      <AlertTitle>
        {isSingle
          ? "1 figure couldn't be copied from Google Drive"
          : `${files.length} figures couldn't be copied from Google Drive`}
      </AlertTitle>
      <AlertDescription>
        {isSingle
          ? "Its file isn't shared with our import account. Share the file, or the folder it's in, with this address (or ask its owner to), then re-sync."
          : "Their files aren't shared with our import account. Share each file, or the folder they're in, with this address (or ask their owner to), then re-sync."}
      </AlertDescription>
      <ShareWithServiceAccount className="mt-2" emailAddress={serviceEmail} />
      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <ul
          aria-label="Files to share"
          className="flex flex-wrap gap-x-4 gap-y-1"
        >
          {files.map((file) => (
            <li key={file.key}>
              <a
                className="text-caption-30 text-fg-strong inline-flex items-center gap-1 font-medium underline underline-offset-4"
                href={file.href}
                rel="noopener noreferrer"
                target="_blank"
              >
                {file.title}
                <ArrowUpRight aria-hidden className="size-3.5" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
        <Button
          aria-busy={isResyncing}
          className="shrink-0 gap-2"
          disabled={resyncDisabled || isResyncing}
          intent="outline"
          size="sm"
          onClick={handleResync}
        >
          <RefreshCw
            aria-hidden
            className={cn("size-3.5", isResyncing && "animate-spin")}
          />
          {isResyncing ? "Syncing…" : "Re-sync doc"}
        </Button>
      </div>
      <FieldError announce message={resyncError} />
    </Alert>
  );
}
