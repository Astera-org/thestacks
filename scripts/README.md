# Scripts

Useful scripts for The Stacks

## Setup

Copy the environment template and fill in the values:

```sh
cp .env.template .env
```

| Variable                          | Scripts      | Description                                                                  |
| --------------------------------- | ------------ | ---------------------------------------------------------------------------- |
| `VERCEL_AUTOMATION_BYPASS_SECRET` | All          | Optional. Bypasses Vercel deployment protection on preview deployments       |
| `PUB_TEST_USERNAME`               | `create-pub` | User to log in as, by username or email                                      |
| `PUB_TEST_PASSWORD`               | `create-pub` | Optional. When empty, the script asks for the password in the terminal       |
| `PUB_TEST_GDOC_URL`               | `create-pub` | Google Doc to import, shared as "anyone with the link"                       |
| `PUB_BYLINE_AUTHORS`              | `create-pub` | Optional. Comma-separated usernames to add as contributors in the byline     |
| `PUB_CONTRIBUTORS`                | `create-pub` | Optional. Comma-separated usernames to add as contributors not in the byline |

## `compare-render.ts`

Compares how a publication renders on a deployment (usually a local frontend, sometimes a Vercel preview) against production. It loads the publication page on both sites in headless Chromium and compares three regions of the page separately: the header (title, abstract, metadata), the body column (body, contributors, references) and the table of contents. Each region is compared three ways: normalized DOM, visible text, and a pixel diff of a screenshot.

Before rendering, it fetches `/publications/<slug>.json` from both sites and warns if the data differs. A local frontend usually talks to the staging backend, so differences may come from data rather than code. Comments (including the comment count in the table of contents), social posts, iframes and timestamps are excluded because they differ between backends and loads.

### Usage

```sh
pnpm exec playwright install chromium  # once
pnpm run compare-render localhost:3000 <slug>
pnpm run compare-render https://my-preview.vercel.app <slug> --version v2
```

| Option        | Default                 | Description                                                  |
| ------------- | ----------------------- | ------------------------------------------------------------ |
| `--version`   | latest                  | Publication version to compare, e.g. `v2`                    |
| `--prod`      | `https://thestacks.org` | Origin to compare against                                    |
| `--width`     | `1280`                  | Viewport width in pixels                                     |
| `--threshold` | `0.01`                  | Pixel mismatch percentage that counts as a visual difference |

The script reports one of three results:

- **Visual difference** (in any region, the pixel mismatch exceeds `--threshold` or the region changed size): prints `Result: renders differ` to stderr and exits with status 1.
- **DOM or text difference only:** prints a warning to stderr and exits 0, since markup changes often don't change what readers see.
- **No difference:** prints `Result: renders match` to stdout and exits 0.

Each run writes to a new folder, `data/<date>-render-comparison/<slug>/<time>/`, with the date and time in UTC. The slug folder is `<slug>-<version>` when `--version` is given. When the deployment isn't local, the slug folder sits inside a folder named after the first part of the deployment's domain name, e.g. `data/<date>-render-comparison/my-preview/<slug>/<time>/` for `my-preview.vercel.app`.

Artifacts are grouped by type, with one set of files per region (`header`, `body`, `sidebar`):

```
summary.json                  results for all regions
prod.json, deploy.json        publication data, only when it differs
html/<region>.prod.html       normalized DOM
html/<region>.deploy.html
html/<region>.diff            DOM diff
txt/<region>.prod.txt         visible text
txt/<region>.deploy.txt
txt/<region>.diff             text diff
png/<region>.prod.png         screenshot
png/<region>.deploy.png
png/<region>.diff.png         pixel diff
```

When fewer than 0.01% of a region's pixels differ, they are hard to find in `png/<region>.diff.png`, so the script also writes `png/<region>.detail-<n>.png` for up to 10 groups of nearby differing pixels, and lists the boxes under `mismatchBoxes` in `summary.json`. Each crop is zoomed and shows prod, deploy, and an overlay of the two. In the overlay, red is ink only on prod and cyan ink only on deploy, so a glyph shifted by a pixel shows a red edge on one side and a cyan edge on the other.

Each run writes them to a new folder, `data/<date>-render-comparison/<slug>/<time>/` (UTC, `HH-MM-SS`), which is gitignored. `summary.json` is written last, so a folder without it is from a run that didn't finish.

The Vite dev server renders a little differently from a production build. For pixel-accurate results, compare against a local production build (`pnpm run build && npm start` in `frontend/`). Set `VERCEL_AUTOMATION_BYPASS_SECRET` in `.env` to compare against protected Vercel previews; it is never sent to localhost.

## `create-pub.ts`

An end-to-end smoke test of creating a publication, run by hand (it is not part of CI). It drives the real UI in Chromium:

1. logs in through `/login`;
2. imports `PUB_TEST_GDOC_URL` on `/publications/new`;
3. waits for the imported media to finish uploading;
4. sets the contributors, if `PUB_BYLINE_AUTHORS` or `PUB_CONTRIBUTORS` is set;
5. sets the pub type to `Resource` and adds the tag `test`;
6. saves the draft and checks that it could be released, by opening the release dialog and cancelling it;
7. prints the URL of the edit page.

It never releases the publication. Review the draft on the edit page and release it yourself if it looks right. If the draft isn't ready to release, the script prints the page's checklist of things to fix and exits with status 1, still printing the edit page URL.

### Usage

```sh
pnpm exec playwright install chromium  # once
pnpm run create-pub localhost:3000     # everything else from .env
pnpm run create-pub localhost:3000 --headed --slow-mo 250
pnpm run create-pub https://my-preview.vercel.app
```

The deployment is the only positional argument and is required. A bare host like `localhost:3000` or `my-preview.vercel.app` works, as in `compare-render`.

| Option             | Default              | Description                                        |
| ------------------ | -------------------- | -------------------------------------------------- |
| `--username`       | `PUB_TEST_USERNAME`  | User to log in as                                  |
| `--gdoc`           | `PUB_TEST_GDOC_URL`  | Google Doc to import                               |
| `--byline-authors` | `PUB_BYLINE_AUTHORS` | Contributors in the byline                         |
| `--contributors`   | `PUB_CONTRIBUTORS`   | Contributors not in the byline                     |
| `--headed`         | off                  | Show the browser                                   |
| `--slow-mo`        | `0`                  | Milliseconds to pause between browser actions      |
| `--force-prod`     | off                  | Allow running against production (`thestacks.org`) |

The password is only read from `PUB_TEST_PASSWORD` or the terminal, never from a flag, so it doesn't end up in shell history.

**Contributors.** When either list is set, the draft's contributors are made to match the two lists exactly: anyone the import added who isn't listed is removed, and the byline switch is set for those who are. When both are empty, the contributors from the import are kept. Each entry is a username (an `@` in front is fine), optionally followed by CRediT roles separated by `;`, e.g. `alice:Writing;Editing,bob`. Entries without roles get `Writing`. Roles of contributors the import already added are left as they are. `PUB_BYLINE_AUTHORS` needs at least one user when the lists are used, since releasing requires a byline author, and a user can't be in both lists.

**Use a dedicated test account, not your own.** The Playwright trace saved on failure records the password, the session cookies and `VERCEL_AUTOMATION_BYPASS_SECRET` in plain text, and traces tend to get shared when debugging. With a test account, a leaked trace exposes only that account. The account must be able to create publications (`can_create_publications`) and have a verified email.

**Each run leaves a draft publication behind**, so point it at staging or a preview deployment. The script refuses to run against production unless `--force-prod` is passed.

Each run writes to `data/<date>-create-pub/<time>/` (UTC). On success it saves a full-page screenshot of the edit page as `success.png`. On failure it exits with status 1 and saves `failure.png` and a Playwright trace, `trace.zip`. Open the trace with `pnpm exec playwright show-trace <path>/trace.zip`.
