import { getSocialPreviewById } from "@/apiv1/publications";
import Button from "@/components/stacks-ui/Button";
import type { SaveStatus } from "@/hooks/use-edit-publication/types";
import { socialPreviewDraftPath } from "@/lib/socialPreview";
import { filterPublicationTypeTags } from "@/lib/utils";
import type { PublicationV1 } from "@/types/v1";
import { useEffect, useState } from "react";
import Row from "./Row";
import SocialPreviewModal, {
  type SocialPreviewFields,
} from "./SocialPreviewModal";

/**
 * The image social sites show when the pub is shared, with a button to edit
 * it. The thumbnail is drawn from the saved settings with the visitor's
 * session, so it's never a cached copy.
 */
export default function SocialPreviewRow({
  disabled,
  isReleased,
  publication,
  saveStatus,
}: {
  disabled?: boolean;
  isReleased: boolean;
  publication: PublicationV1;
  /** The details' save status: the image is drawn from what's saved. */
  saveStatus: SaveStatus;
}) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<SocialPreviewFields | null>(null);

  // The default label and byline are the pub's type tag and organization.
  // Once a change to them is saved, ask for the image again.
  const defaults = JSON.stringify([
    filterPublicationTypeTags(publication.tags ?? [])[0] ?? null,
    publication.orgs?.[0]?.name ?? null,
  ]);
  const [revision, setRevision] = useState({ defaults, count: 0 });
  if (
    revision.defaults !== defaults &&
    (saveStatus === "saved" || saveStatus === "loaded")
  ) {
    setRevision({ defaults, count: revision.count + 1 });
  }

  useEffect(() => {
    if (!isReleased) return;
    let cancelled = false;
    getSocialPreviewById(publication.id).then(
      (settings) => {
        // A save that finished first has the newer settings.
        if (!cancelled) setSaved((prev) => prev ?? settings);
      },
      // The thumbnail is a convenience; the modal reports load errors.
      () => {}
    );
    return () => {
      cancelled = true;
    };
  }, [isReleased, publication.id]);

  return (
    <Row
      hint="How the pub looks when its link is shared on social sites."
      id="newpub_social_preview"
      label="Social preview"
      optional
    >
      <div className="flex flex-wrap items-center gap-4">
        {!disabled && (
          <Button intent="outline" size="sm" onClick={() => setOpen(true)}>
            Edit preview
          </Button>
        )}
        {isReleased ? (
          saved && (
            <img
              alt="How the pub looks when shared now"
              className="border-border aspect-[1200/630] w-48 rounded-md border object-cover"
              src={socialPreviewDraftPath(
                publication.slug,
                saved,
                revision.count
              )}
            />
          )
        ) : (
          <p className="text-body-20 text-fg-muted">
            (image visible once the pub is released)
          </p>
        )}
      </div>
      <SocialPreviewModal
        isReleased={isReleased}
        open={open}
        publication={publication}
        revision={revision.count}
        onClose={() => setOpen(false)}
        onSaved={setSaved}
      />
    </Row>
  );
}
