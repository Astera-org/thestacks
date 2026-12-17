import {
  namespaceIssueMessage,
  RequestError,
  type ValidationIssue,
} from "@/api/errors";
import {
  getSocialPreviewById,
  putSocialPreviewById,
  type PutSocialPreviewRequestV1,
} from "@/apiv1/publications";
import { LoadingSpinner } from "@/components/LoadingSpinner";
import Button from "@/components/stacks-ui/Button";
import Checkbox from "@/components/stacks-ui/Checkbox";
import Dialog from "@/components/stacks-ui/Dialog";
import Input from "@/components/stacks-ui/Input";
import { markdownToText } from "@/lib/markdown";
import {
  SOCIAL_PREVIEW_MAX_LENGTH,
  socialPreviewDraftPath,
  socialPreviewFigures,
  type SocialPreviewSettings,
} from "@/lib/socialPreview";
import { cn, filterPublicationTypeTags } from "@/lib/utils";
import type { PublicationV1 } from "@/types/v1";
import { useDebounce } from "@uidotdev/usehooks";
import { ImageOff } from "lucide-react";
import { useEffect, useState } from "react";
import FieldError from "./FieldError";
import FieldLabel from "./FieldLabel";
import { ModalBusyButton, ModalNote } from "./ModalParts";

/** The settings the modal edits: all but the layout. */
export type SocialPreviewFields = Omit<SocialPreviewSettings, "type">;

/** A label or byline: its text, or hidden (sent as `""`). */
type HideableText = { text: string; hidden: boolean };

type FormState = {
  label: HideableText;
  title: string;
  byline: HideableText;
  figure: string | null;
};

const PREVIEW_DEBOUNCE_MS = 500;

function hideable(value: string | null): HideableText {
  return { text: value ?? "", hidden: value === "" };
}

function toForm(settings: SocialPreviewFields): FormState {
  return {
    label: hideable(settings.previewPubTypeText),
    title: settings.previewTitleText ?? "",
    byline: hideable(settings.previewBylineText),
    figure: settings.previewFigureUrl,
  };
}

/** Empty means the default (`null`); hidden means none (`""`). */
function hideableValue({ text, hidden }: HideableText): string | null {
  if (hidden) return "";
  return text.trim() || null;
}

/** The settings the form describes, as Raven stores them. */
export function formSettings(form: FormState): SocialPreviewFields {
  return {
    previewPubTypeText: hideableValue(form.label),
    previewTitleText: form.title.trim() || null,
    previewBylineText: hideableValue(form.byline),
    previewFigureUrl: form.figure,
  };
}

function tooLong(
  value: string | null,
  field: keyof typeof SOCIAL_PREVIEW_MAX_LENGTH
): string | null {
  const max = SOCIAL_PREVIEW_MAX_LENGTH[field];
  return value && value.length > max ? `At most ${max} characters` : null;
}

function sameSettings(a: SocialPreviewFields, b: SocialPreviewFields) {
  return (
    a.previewPubTypeText === b.previewPubTypeText &&
    a.previewTitleText === b.previewTitleText &&
    a.previewBylineText === b.previewBylineText &&
    a.previewFigureUrl === b.previewFigureUrl
  );
}

/**
 * Edits what the pub's social preview image shows. The settings belong to
 * the publication, not a version, so they're loaded and saved here, apart
 * from the draft, and apply as soon as they're saved.
 */
export default function SocialPreviewModal({
  isReleased,
  onClose,
  onSaved,
  open,
  publication,
  revision,
}: {
  /** The image's default title is the released one, not the draft's. */
  isReleased: boolean;
  onClose: () => void;
  onSaved: (settings: SocialPreviewFields) => void;
  open: boolean;
  publication: PublicationV1;
  revision?: number;
}) {
  const [saved, setSaved] = useState<SocialPreviewFields | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [issues, setIssues] = useState<ValidationIssue[] | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  // Start over each time the modal opens: edits from an earlier opening are
  // dropped, and the saved settings are loaded again.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSaved(null);
      setForm(null);
      setLoadError(null);
      setIssues(null);
      setSaveError(null);
    }
  }

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    getSocialPreviewById(publication.id).then(
      (settings) => {
        if (cancelled) return;
        setSaved(settings);
        setForm(toForm(settings));
      },
      (error: unknown) => {
        if (cancelled) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Couldn't load the preview settings"
        );
      }
    );
    return () => {
      cancelled = true;
    };
  }, [open, publication.id, loadAttempt]);

  // Before the first release, the default title is the draft's, as text.
  const markdownTitle = publication.title ?? "";
  useEffect(() => {
    if (!open || isReleased) return;
    let cancelled = false;
    markdownToText(markdownTitle).then((text) => {
      if (!cancelled) setDraftTitle(text.trim());
    });
    return () => {
      cancelled = true;
    };
  }, [open, isReleased, markdownTitle]);

  const settings = form ? formSettings(form) : null;
  const previewPath = settings
    ? socialPreviewDraftPath(publication.slug, settings, revision)
    : null;
  const debouncedPreviewPath = useDebounce(previewPath, PREVIEW_DEBOUNCE_MS);

  const limitErrors = {
    previewPubTypeText: tooLong(
      settings?.previewPubTypeText ?? null,
      "previewPubTypeText"
    ),
    previewTitleText: tooLong(
      settings?.previewTitleText ?? null,
      "previewTitleText"
    ),
    previewBylineText: tooLong(
      settings?.previewBylineText ?? null,
      "previewBylineText"
    ),
  };
  const fieldError = (field: keyof typeof limitErrors) =>
    limitErrors[field] ?? namespaceIssueMessage(issues, field);
  const invalid = Object.values(limitErrors).some(Boolean);
  const changed = !!settings && !!saved && !sameSettings(settings, saved);

  const update = (next: Partial<FormState>) => {
    setForm((current) => current && { ...current, ...next });
    setIssues(null);
    setSaveError(null);
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setIssues(null);
    setSaveError(null);
    try {
      const body: PutSocialPreviewRequestV1 = settings;
      const result = await putSocialPreviewById(publication.id, body);
      onSaved(result);
      onClose();
    } catch (error) {
      const apiError = error instanceof RequestError ? error.apiError : null;
      if (apiError?.kind === "validation") {
        setIssues(apiError.issues);
        // Issues the fields don't show go in the footer.
        const shown = new Set<unknown>(Object.keys(limitErrors));
        shown.add("previewFigureUrl");
        const other = apiError.issues.filter(
          (issue) => !shown.has(issue.path[0])
        );
        setSaveError(
          other.length ? other.map((issue) => issue.message).join(" ") : null
        );
      } else {
        setSaveError(
          error instanceof Error ? error.message : "Couldn't save the preview"
        );
      }
    } finally {
      setSaving(false);
    }
  };

  const typeTag = filterPublicationTypeTags(publication.tags ?? [])[0];
  const orgName = publication.orgs?.[0]?.name;
  const titlePlaceholder = isReleased
    ? "The released title"
    : draftTitle || "The pub's title";

  return (
    <Dialog
      footerEnd={
        // ml-auto keeps the buttons right when there's no error beside them.
        <div className="ml-auto flex flex-wrap items-center gap-3">
          <Button
            disabled={saving}
            intent="outline"
            size="sm"
            onClick={onClose}
          >
            Cancel
          </Button>
          <ModalBusyButton
            busy={saving}
            busyLabel="Saving…"
            disabled={!changed || invalid || saving}
            onClick={handleSave}
          >
            Save
          </ModalBusyButton>
        </div>
      }
      footerStart={
        saveError ? <FieldError announce message={saveError} /> : undefined
      }
      kicker="Social preview"
      open={open}
      size="wide"
      title="Edit the preview image"
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      {loadError ? (
        <div className="flex flex-col items-start gap-2">
          <FieldError announce message={loadError} />
          <Button
            intent="outline"
            size="sm"
            onClick={() => {
              setLoadError(null);
              setLoadAttempt((n) => n + 1);
            }}
          >
            Retry
          </Button>
        </div>
      ) : !form ? (
        <div className="flex justify-center p-6">
          <LoadingSpinner size={24} />
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="flex flex-col gap-5 md:order-1">
            <HideableField
              disabled={saving}
              error={fieldError("previewPubTypeText")}
              label="Label"
              placeholder={
                typeTag ? `${typeTag} (from your tags)` : "None (no type tag)"
              }
              value={form.label}
              onChange={(label) => update({ label })}
            />
            <Input
              disabled={saving}
              error={fieldError("previewTitleText") ?? undefined}
              label="Title"
              placeholder={titlePlaceholder}
              value={form.title}
              onChange={(e) => update({ title: e.target.value })}
            />
            <HideableField
              disabled={saving}
              error={fieldError("previewBylineText")}
              label="Byline"
              placeholder={
                orgName
                  ? `${orgName} (your organization)`
                  : "None (no community)"
              }
              value={form.byline}
              onChange={(byline) => update({ byline })}
            />
            <FigurePicker
              current={saved?.previewFigureUrl ?? null}
              disabled={saving}
              error={namespaceIssueMessage(issues, "previewFigureUrl")}
              mediaAssets={publication.mediaAssets ?? []}
              value={form.figure}
              onChange={(figure) => update({ figure })}
            />
          </div>

          <div className="flex flex-col gap-3 max-md:-order-1 md:order-2">
            <PreviewImage path={debouncedPreviewPath} />
            {isReleased && (
              <ModalNote>
                This pub is live: changes apply as soon as you save. Without a
                title of your own, the image shows the released title, so a new
                release changes it.
              </ModalNote>
            )}
          </div>
        </div>
      )}
    </Dialog>
  );
}

/** A text field whose default can be turned off with "Hide". */
function HideableField({
  disabled,
  error,
  label,
  onChange,
  placeholder,
  value,
}: {
  disabled: boolean;
  error: string | null | undefined;
  label: string;
  onChange: (value: HideableText) => void;
  placeholder: string;
  value: HideableText;
}) {
  return (
    <Input
      disabled={disabled || value.hidden}
      error={error ?? undefined}
      label={label}
      labelAction={
        <Checkbox
          align="center"
          aria-label={`Hide ${label.toLowerCase()}`}
          checked={value.hidden}
          disabled={disabled}
          onChange={(e) => onChange({ ...value, hidden: e.target.checked })}
        >
          <span className="text-body-20 text-fg">Hide</span>
        </Checkbox>
      }
      placeholder={value.hidden ? "Hidden" : placeholder}
      value={value.hidden ? "" : value.text}
      onChange={(e) => onChange({ ...value, text: e.target.value })}
    />
  );
}

/**
 * One of the pub's images, or none. Only formats the renderer draws are
 * offered; a saved figure that's no longer among them stays selectable.
 */
function FigurePicker({
  current,
  disabled,
  error,
  mediaAssets,
  onChange,
  value,
}: {
  current: string | null;
  disabled: boolean;
  error: string | undefined;
  mediaAssets: PublicationV1["mediaAssets"];
  onChange: (figure: string | null) => void;
  value: string | null;
}) {
  const urls = [
    ...new Set(socialPreviewFigures(mediaAssets).map((a) => a.publicUrl)),
  ];
  if (current && !urls.includes(current)) urls.unshift(current);

  const optionClass =
    "border-border relative flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-lg border bg-surface-sunken has-[:checked]:border-gray-blue-900 has-[:checked]:ring-2 has-[:checked]:ring-gray-blue-900 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:disabled]:cursor-not-allowed";

  return (
    <fieldset disabled={disabled}>
      <legend className="contents">
        <FieldLabel>Figure</FieldLabel>
      </legend>
      <div className="-m-1 grid max-h-60 grid-cols-4 gap-2 overflow-y-auto overscroll-contain p-1">
        <label className={optionClass}>
          <input
            checked={value === null}
            className="sr-only"
            name="social-preview-figure"
            type="radio"
            onChange={() => onChange(null)}
          />
          <span className="text-caption-20 text-fg-muted flex flex-col items-center gap-1 text-center">
            <ImageOff aria-hidden className="size-4" />
            No figure
          </span>
        </label>
        {urls.map((url, i) => (
          <label key={url} className={optionClass}>
            <input
              checked={value === url}
              className="sr-only"
              name="social-preview-figure"
              type="radio"
              onChange={() => onChange(url)}
            />
            <img
              alt={url === current ? "Current figure" : `Image ${i + 1}`}
              className="size-full object-contain"
              loading="lazy"
              src={url}
            />
          </label>
        ))}
      </div>
      {urls.length === 0 && (
        <p className="text-caption-20 text-fg-muted mt-2">
          This pub has no PNG, JPEG, GIF, or SVG images to use.
        </p>
      )}
      <FieldError message={error} />
    </fieldset>
  );
}

/** The image as it would be drawn, at the 1200×630 it's designed for. */
function PreviewImage({ path }: { path: string | null }) {
  const [status, setStatus] = useState<"loading" | "loaded" | "error">(
    "loading"
  );
  const [shownPath, setShownPath] = useState(path);
  if (path !== shownPath) {
    setShownPath(path);
    setStatus("loading");
  }

  return (
    <div className="border-border bg-surface-sunken relative aspect-[1200/630] w-full overflow-hidden rounded-lg border">
      {path && (
        <img
          alt="The pub as it would look when shared"
          className={cn(
            "size-full object-contain transition-opacity motion-reduce:transition-none",
            status === "loading" && "opacity-60"
          )}
          src={path}
          onError={() => setStatus("error")}
          onLoad={() => setStatus("loaded")}
        />
      )}
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center">
          <LoadingSpinner size={24} />
        </div>
      )}
      {status === "error" && (
        <div
          className="bg-surface-sunken text-body-20 text-fg-muted absolute inset-0 flex items-center justify-center p-4 text-center"
          role="status"
        >
          Couldn&rsquo;t draw the preview.
        </div>
      )}
    </div>
  );
}
