import { CopyIcon } from "@/components/icons";
import Tooltip from "@/components/stacks-ui/Tooltip";
import { cn } from "@/lib/utils";
import { CheckIcon } from "lucide-react";
import { useCallback, useState } from "react";

interface CopyButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  text: string;
  className?: string;
  tooltipContent?: string;
  /** Tooltip color treatment. Use "light" over dark surfaces. Defaults to "dark". */
  tooltipVariant?: "dark" | "light";
}

export default function CopyButton(props: CopyButtonProps) {
  const { text, className, tooltipContent, tooltipVariant, ...rest } = props;

  const [isCopied, setIsCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(text);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  }, [text]);

  const label = tooltipContent || "Copy";

  return (
    <Tooltip label={label} side="top" variant={tooltipVariant}>
      <button
        type="button"
        aria-label={label}
        className={cn(
          "hover:bg-info-900 relative w-6 shrink-0 rounded-full p-1",
          isCopied ? "bg-info-900" : "bg-carbon-700 hover:opacity-75",
          className
        )}
        onClick={handleCopy}
        {...rest}
      >
        {/* One ping in the button's own color to confirm the copy; the default
            animate-ping loops forever, so run the keyframes once instead. */}
        {isCopied && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-0 animate-[ping_1s_cubic-bezier(0,0,0.2,1)] rounded-full bg-inherit motion-reduce:hidden"
          />
        )}
        {isCopied ? (
          <CheckIcon className="text-fg-inverted relative h-full w-full" />
        ) : (
          <CopyIcon className="text-fg-inverted relative h-full w-full" />
        )}
      </button>
    </Tooltip>
  );
}
