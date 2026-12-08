import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import { CircleAlert, CircleCheck, TriangleAlert } from "lucide-react";

const alertVariants = cva("flex items-start gap-3 border px-4 py-3.5", {
  variants: {
    intent: {
      error: "border-error-800/20 bg-error-700 text-error-900",
      warning: "border-warning-900/30 bg-warning-700 text-fg-strong",
      success: "border-success-800/20 bg-success-700 text-success-900"
    },
    variant: {
      default: "rounded-xl",
      // Inside a form: matches the radius of Input and non-pill Button.
      form: "rounded-lg"
    }
  },
  defaultVariants: { intent: "error", variant: "default" }
});

const ICONS = {
  error: CircleAlert,
  warning: TriangleAlert,
  success: CircleCheck
};
const ICON_COLORS = {
  error: "text-error-900",
  warning: "text-warning-900",
  success: "text-success-900"
};

type AlertProps = React.HTMLAttributes<HTMLDivElement> &
  VariantProps<typeof alertVariants> & {
    /** Control shown at the end of the alert, e.g. a retry button. */
    action?: React.ReactNode;
  };

export function Alert({
  intent,
  variant,
  action,
  className,
  children,
  ...rest
}: AlertProps) {
  const tone = intent ?? "error";
  const Icon = ICONS[tone];
  return (
    <div
      // Success isn't urgent, so announce it politely.
      role={tone === "success" ? "status" : "alert"}
      className={cn(alertVariants({ intent, variant }), className)}
      {...rest}
    >
      <Icon
        aria-hidden
        className={cn("mt-1 size-4 shrink-0", ICON_COLORS[tone])}
      />
      <div className="text-body-30 flex min-w-0 flex-1 flex-col gap-1">
        {children}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export function AlertTitle({
  className,
  ...rest
}: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-body-30 font-medium", className)} {...rest} />;
}

export function AlertDescription({
  className,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-body-30 text-fg", className)} {...rest} />;
}
