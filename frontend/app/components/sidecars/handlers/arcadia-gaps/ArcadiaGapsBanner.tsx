import { ChatBubbleIcon } from "@/components/icons";
import type { SidecarProps } from "@/components/sidecars/handler";
import type { ArcadiaGaps } from "@/components/sidecars/handlers/arcadia-gaps/arcadiaGapsHandler";
import Button from "@/components/stacks-ui/Button";
import CollapsibleRegion from "@/components/stacks-ui/CollapsibleRegion";
import { escapeMarkdown, quoteMarkdown } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { ChevronUp } from "lucide-react";
import { useId, useState } from "react";

type ArcadiaGap = ArcadiaGaps["gaps"][number];

function toGapCommentMarkdown({ title, description }: ArcadiaGap): string {
  const boldTitle = `**${escapeMarkdown(title.split(/\s+/).join(" "))}**`;
  const quote = quoteMarkdown(`${boldTitle}\n\n${escapeMarkdown(description)}`);
  return `Auto-generated gap:\n\n${quote}`;
}

export default function ArcadiaGapsBanner({
  sidecar,
  actions
}: SidecarProps<ArcadiaGaps>) {
  const { gaps } = sidecar.data;
  const [isExpanded, setIsExpanded] = useState(false);
  const [isDismissed, setIsDismissed] = useState(false);
  const headingId = useId();
  const gapsId = useId();
  const toggleId = useId();

  if (isDismissed) return null;

  const isSingleGap = gaps.length === 1;
  const gapNoun = isSingleGap ? "gap" : "gaps";

  const commentOnGap = (gap: ArcadiaGap) => {
    setIsExpanded(false);
    // The gap's button hides as the list collapses; the sign-in modal returns
    // focus to whatever had it, so give it to the toggle, which stays in view.
    document.getElementById(toggleId)?.focus({ preventScroll: true });
    actions.prefillInComments(toGapCommentMarkdown(gap));
  };

  return (
    <section
      aria-labelledby={headingId}
      className="bg-gray-blue-500 text-fg-inverted"
    >
      <div className="max-w-container mx-auto w-full px-4 py-4 md:px-8">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 id={headingId} className="text-body-30 font-semibold">
            How can you improve this work?
          </h2>
          <span aria-hidden className="bg-fg-inverted/30 h-7 w-px" />
          <span className="bg-primary text-body-20 flex size-7 items-center justify-center rounded-full">
            {gaps.length}
          </span>
          <span className="text-caption-40 font-mono tracking-wide">
            Auto-generated {gapNoun}
          </span>
          <div className="ml-auto flex items-center gap-5">
            <button
              type="button"
              className="text-caption-40 font-mono font-normal underline underline-offset-4 hover:no-underline"
              onClick={() => setIsDismissed(true)}
            >
              Dismiss
            </button>
            <Button
              id={toggleId}
              size="sm"
              className="gap-1.5"
              aria-expanded={isExpanded}
              aria-controls={gapsId}
              onClick={() => setIsExpanded(!isExpanded)}
            >
              {isExpanded ? `Hide ${gapNoun}` : `Show ${gapNoun}`}
              <ChevronUp
                aria-hidden
                className={cn(
                  "size-4 transition-transform duration-200 ease-out motion-reduce:transition-none",
                  !isExpanded && "rotate-180"
                )}
              />
            </Button>
          </div>
        </div>
        <CollapsibleRegion
          id={gapsId}
          isOpen={isExpanded}
          onOpenChange={setIsExpanded}
          className="flex max-h-[50dvh] flex-col gap-5 overflow-y-auto overscroll-contain pt-5"
        >
          <p className="text-body-30">
            Improve this pub by fixing or building on{" "}
            {isSingleGap ? "this LLM-flagged gap" : "these LLM-flagged gaps"}.
            Leave a comment, design an experiment or submit a pull request.
          </p>
          <ul
            className={cn(
              "grid gap-3",
              gaps.length === 2 && "grid-cols-2",
              gaps.length === 3 && "grid-cols-3"
            )}
          >
            {gaps.map((gap, index) => (
              <li
                key={index}
                className={cn(
                  "bg-sky-blue-100 text-fg-strong rounded-2xl px-5 py-4 wrap-break-word",
                  isSingleGap
                    ? "grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] items-center gap-6"
                    : "flex flex-col pb-5"
                )}
              >
                <h3 className="text-headline-10 font-serif">{gap.title}</h3>
                <p
                  className={cn(
                    "text-body-20 max-h-[20dvh] overflow-y-auto",
                    !isSingleGap && "mt-2 mb-5"
                  )}
                >
                  {gap.description}
                </p>
                <div
                  className={
                    isSingleGap
                      ? undefined
                      : "border-fg-strong/10 mt-auto flex justify-end border-t pt-5"
                  }
                >
                  <button
                    type="button"
                    className="text-caption-40 flex items-center gap-2 font-mono font-normal hover:underline"
                    aria-label={`Comment on ${gap.title}`}
                    onClick={() => commentOnGap(gap)}
                  >
                    <ChatBubbleIcon aria-hidden className="size-4" />
                    Comment
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </CollapsibleRegion>
      </div>
    </section>
  );
}
