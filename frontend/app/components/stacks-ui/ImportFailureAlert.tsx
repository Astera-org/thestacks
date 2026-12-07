import type { ImportFailure } from "@/api/errors";
import {
  Alert,
  AlertDescription,
  AlertTitle
} from "@/components/stacks-ui/Alert";
import { ShareWithServiceAccount } from "@/components/stacks-ui/ShareWithServiceAccount";

/**
 * Explains a failed Google Doc import. When the doc wasn't shared with our
 * service account, it says so and offers the address to share with.
 */
export function ImportFailureAlert({
  className,
  failure,
  title
}: {
  className?: string;
  failure: ImportFailure;
  title: string;
}) {
  return (
    <Alert className={className} intent="warning">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>
        {failure.message}
        {failure.serviceEmail &&
          " Share your Google Doc with our import account (Viewer access is enough), then try again."}
      </AlertDescription>
      {failure.serviceEmail && (
        <ShareWithServiceAccount
          className="mt-3"
          emailAddress={failure.serviceEmail}
        />
      )}
    </Alert>
  );
}
