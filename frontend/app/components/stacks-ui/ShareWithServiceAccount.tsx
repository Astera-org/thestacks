import CopyButton from "@/components/stacks-ui/CopyButton";
import { cn } from "@/lib/utils";

/**
 * The service account address with an attached copy button. The address is
 * shown in full and selects in one click, so manual copying works too.
 */
export function ShareWithServiceAccount({
  emailAddress,
  className
}: {
  emailAddress: string | null;
  className?: string;
}) {
  if (!emailAddress) return null;

  return (
    <div
      className={cn(
        "bg-surface border-border-strong flex items-center gap-2 rounded-lg border py-2 pr-2 pl-3",
        className
      )}
    >
      <span className="text-caption-30 text-fg min-w-0 flex-1 font-mono break-all select-all">
        {emailAddress}
      </span>
      <CopyButton text={emailAddress} tooltipContent="Copy address" />
    </div>
  );
}
