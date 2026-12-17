# Arcadia gaps sidecar

Shows up to three LLM-flagged gaps in a publication as a banner along the bottom of the page. Readers can comment on a gap: the comment box opens with the gap quoted in it.

A signed-out reader is taken to the comments section and asked to sign in or sign up in a modal. The quote is kept for that browser tab, and the comment box opens with it once they're signed in, whether through the modal, the comments section's log-in prompt, or another tab (for example, to confirm a sign-up's email).

The banner shows on desktop only (the `md` breakpoint and up), and it starts collapsed. Dismissing it hides it only until the banner is shown again, for example after a reload, a version switch, leaving the page and coming back (including to log in), or narrowing the window below `md` and widening it again.

## Type

`org.arcadia.gaps/v1`

The sidecar is scoped to a version. It shows only on the published version it's attached to. A new version starts without it.

## Payload

The sidecar's `data` must match the schema in `arcadiaGapsHandler.ts`:

```json
{
  "gaps": [
    {
      "title": "No replication in a second cell line",
      "description": "All results come from HEK293 cells, so it's unclear whether the effect generalizes."
    }
  ]
}
```

- `gaps` has 1 to 3 items.
- `title` and `description` are strings that aren't empty or only whitespace. Whitespace around them is trimmed.
- Both are plain text. Markdown isn't rendered, and it's escaped when a gap is quoted into a comment.
- Other fields are ignored.

If `data` doesn't match, the page doesn't show the sidecar and logs the validation error to the browser console.

## Attach it to a version

Attach the sidecar to a published version through the v1 API. You need to be signed in as a user with edit permission on the publication.

```http
POST /api/v1/publications/id/{publicationUlid}/versions/v{versionNumber}/sidecars
Content-Type: application/json

{
  "type": "org.arcadia.gaps/v1",
  "data": { "gaps": [{ "title": "…", "description": "…" }] }
}
```

- `{publicationUlid}` is the publication's `publication_ulid`, and `v{versionNumber}` is a published version, e.g. `v1`.
- A `201` response returns the new sidecar, and its `Location` header gives the sidecar's URL.
- `data` can be at most 1 MiB serialized.

To change or remove it later, use the sidecar's id:

- `PATCH /api/v1/publications/id/{publicationUlid}/sidecars/{sidecarId}` with `{ "data": … }`. The new `data` replaces the old value whole.
- `DELETE /api/v1/publications/id/{publicationUlid}/sidecars/{sidecarId}`

`GET /api/v1/publications/id/{publicationUlid}/versions/v{versionNumber}/sidecars` lists the version's sidecars, which is how you find a sidecar's id.
