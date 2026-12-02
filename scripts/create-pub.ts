/**
 * Creates a draft publication from a Google Doc on a deployment, by driving
 * the real UI: log in, import the doc, set contributors and tags, then check
 * that the draft could be released. It doesn't release it; it prints the edit
 * page's URL so whoever ran it can review the draft and release it by hand.
 * Meant to be run by hand as an end-to-end smoke test; it is not part of CI.
 *
 * Usage:
 *
 * ```sh
 * pnpm run create-pub <deployment-url> [--username <name>] [--gdoc <url>]
 *   [--byline-authors alice,bob] [--contributors carol:Editing;Software]
 *   [--headed] [--slow-mo ms] [--force-prod]
 * ```
 *
 * Every option except the switches can come from an environment variable
 * (see `.env.template`); a flag overrides it. If `PUB_TEST_PASSWORD` is not
 * set, the password is asked for in the terminal.
 *
 * Saves a screenshot of the edit page to `data/<date>-create-pub/<time>/`.
 * Exits with status 1 if any step fails, after saving a screenshot and a
 * Playwright trace there instead.
 */

import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import dotenv from "dotenv";
import {
  chromium,
  type BrowserContext,
  type Locator,
  type Page,
} from "playwright";
import { DATA_DIR } from "@/constants";
import { defineNameHelper, routeBypass, toOrigin } from "@/lib/browser";

dotenv.config({ quiet: true });

const STARTED_AT = new Date().toISOString();
const CURRENT_DATE = STARTED_AT.slice(0, 10); // YYYY-MM-DD
const CURRENT_TIME = STARTED_AT.slice(11, 19).replace(/:/g, "-"); // HH-MM-SS, UTC

const PRODUCTION_HOSTS = new Set(["thestacks.org", "www.thestacks.org"]);
const DEFAULT_ROLE = "Writing";
const PUB_TYPE = "Resource";
const FREE_TAG = "test";

/** The import converts the whole doc before it responds. */
const IMPORT_TIMEOUT = 180_000;
/** Media copies to Raven in the background after the import. */
const SETTLE_TIMEOUT = 300_000;
const SAVE_TIMEOUT = 30_000;

interface Contributor {
  username: string;
  roles: string[];
  inByline: boolean;
}

interface Options {
  origin: string;
  username: string;
  password: string;
  gdocUrl: string;
  /** Empty means keep whatever the import set. */
  contributors: Contributor[];
  headed: boolean;
  slowMo: number;
}

/** An expected failure, reported without a stack trace. */
class StepError extends Error {}

function usage(message?: string): never {
  if (message) console.error(`${message}\n`);
  console.error(
    "Usage: pnpm run create-pub <deployment-url> [--username <name>] [--gdoc <url>] [--byline-authors a,b] [--contributors c:Role;Role] [--headed] [--slow-mo ms] [--force-prod]\n\nSee scripts/README.md for the environment variables.",
  );
  process.exit(2);
}

/**
 * Parses `alice:Writing;Editing,bob` into contributors. Usernames may start
 * with `@`; an entry without roles gets {@link DEFAULT_ROLE}.
 */
function parseContributorList(
  value: string | undefined,
  inByline: boolean,
): Contributor[] {
  return (value ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => {
      const [name, roleList = ""] = entry.split(":", 2);
      const roles = roleList
        .split(";")
        .map((role) => role.trim())
        .filter(Boolean);
      return {
        username: name.trim().replace(/^@/, ""),
        roles: roles.length > 0 ? roles : [DEFAULT_ROLE],
        inByline,
      };
    });
}

function checkContributors(contributors: Contributor[]) {
  if (contributors.length === 0) return;
  if (!contributors.some((c) => c.inByline)) {
    usage(
      "PUB_BYLINE_AUTHORS must name at least one user when contributors are set; releasing needs a byline author.",
    );
  }
  const seen = new Set<string>();
  for (const { username } of contributors) {
    const key = username.toLowerCase();
    if (seen.has(key)) {
      usage(
        `${username} is listed more than once in PUB_BYLINE_AUTHORS and PUB_CONTRIBUTORS.`,
      );
    }
    seen.add(key);
  }
}

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    return Promise.reject(
      new StepError(
        "PUB_TEST_PASSWORD is not set and there is no terminal to ask for it.",
      ),
    );
  }
  stdout.write(question);
  stdin.setRawMode(true);
  stdin.setEncoding("utf8");
  stdin.resume();
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: Error) => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") {
          finish();
          return;
        }
        if (char === "\u0003") {
          finish(new StepError("Cancelled."));
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
        } else {
          value += char;
        }
      }
    };
    stdin.on("data", onData);
  });
}

async function parseOptions(): Promise<Options> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      username: { type: "string" },
      gdoc: { type: "string" },
      "byline-authors": { type: "string" },
      contributors: { type: "string" },
      headed: { type: "boolean", default: false },
      "slow-mo": { type: "string", default: "0" },
      "force-prod": { type: "boolean", default: false },
    },
  });
  if (positionals.length !== 1) usage();
  const [deployment] = positionals;

  const env = process.env;
  const username = values.username ?? env.PUB_TEST_USERNAME;
  const gdocUrl = values.gdoc ?? env.PUB_TEST_GDOC_URL;
  const missing = [
    !username && "PUB_TEST_USERNAME (--username)",
    !gdocUrl && "PUB_TEST_GDOC_URL (--gdoc)",
  ].filter(Boolean);
  if (missing.length > 0) usage(`Missing ${missing.join(", ")}.`);

  const origin = toOrigin(deployment);
  if (PRODUCTION_HOSTS.has(new URL(origin).hostname) && !values["force-prod"]) {
    usage(
      `${origin} is production, and every run leaves a draft publication behind. Pass --force-prod to run against it anyway.`,
    );
  }

  const contributors = [
    ...parseContributorList(
      values["byline-authors"] ?? env.PUB_BYLINE_AUTHORS,
      true,
    ),
    ...parseContributorList(values.contributors ?? env.PUB_CONTRIBUTORS, false),
  ];
  checkContributors(contributors);

  const password =
    env.PUB_TEST_PASSWORD || (await promptHidden(`Password for ${username}: `));
  if (!password) usage("The password is empty.");

  return {
    origin,
    username: username!,
    password,
    gdocUrl: gdocUrl!,
    contributors,
    headed: values.headed,
    slowMo: Number(values["slow-mo"]),
  };
}

/** Polls `check` until it returns a value other than undefined or false. */
async function waitFor<T>(
  description: string,
  check: () => Promise<T | undefined | false>,
  timeout: number,
): Promise<T> {
  const deadline = Date.now() + timeout;
  for (;;) {
    const result = await check();
    if (result !== undefined && result !== false) return result;
    if (Date.now() > deadline) {
      throw new StepError(
        `Timed out after ${timeout / 1000}s waiting for ${description}.`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

async function isShown(locator: Locator): Promise<boolean> {
  return locator.isVisible().catch(() => false);
}

/**
 * Waits until React has hydrated the form around `field`. Before then the
 * server-rendered form has no submit handler, so submitting it posts to the
 * route and React Router answers 405.
 */
async function waitForHydration(field: Locator) {
  const form = field.locator("xpath=ancestor::form[1]");
  await form.waitFor();
  await waitFor(
    "the page to finish loading",
    () =>
      form.evaluate((element) =>
        Object.keys(element).some((key) => key.startsWith("__reactProps$")),
      ),
    60_000,
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Elapsed time per step, printed at the end. */
const timings: [string, number][] = [];

async function step<T>(name: string, run: () => Promise<T>): Promise<T> {
  console.log(`→ ${name}`);
  const start = Date.now();
  const result = await run();
  timings.push([name, Date.now() - start]);
  return result;
}

/** Tracks import responses so the script can tell when media has settled. */
interface ImportTracker {
  created?: { publicationId: string; slug: string; importId: string };
  settled: boolean;
}

function trackImports(page: Page): ImportTracker {
  const tracker: ImportTracker = { settled: false };
  page.on("response", async (response) => {
    const { pathname } = new URL(response.url());
    if (!/^\/api\/v1\/imports(\/[^/]+)?$/.test(pathname) || !response.ok()) {
      return;
    }
    const body = await response.json().catch(() => undefined);
    if (!body || typeof body !== "object") return;
    if (response.request().method() === "POST") {
      tracker.created = body;
    }
    if (body.settled === true) tracker.settled = true;
  });
  return tracker;
}

async function logIn(page: Page, options: Options) {
  const response = await page
    .goto(`${options.origin}/login`, { waitUntil: "domcontentloaded" })
    .catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      throw new StepError(
        `Could not load ${options.origin}: ${detail.split("\n")[0]}`,
      );
    });
  if (response?.status() === 401 || response?.status() === 403) {
    throw new StepError(
      `${options.origin} returned ${response.status()}; set or check VERCEL_AUTOMATION_BYPASS_SECRET.`,
    );
  }
  const usernameField = page.getByLabel("Username or Email");
  await waitForHydration(usernameField);
  await usernameField.fill(options.username);
  await page.getByLabel("Password", { exact: true }).fill(options.password);
  await page.getByRole("button", { name: "Log in" }).click();

  const alert = page.getByRole("alert");
  await waitFor(
    "the login to finish",
    async () => {
      if (!new URL(page.url()).pathname.startsWith("/login")) return true;
      if (await isShown(alert)) {
        throw new StepError(`Login failed: ${await alert.innerText()}`);
      }
      return false;
    },
    30_000,
  );
}

async function importDoc(page: Page, options: Options) {
  await page.goto(`${options.origin}/publications/new`, {
    waitUntil: "domcontentloaded",
  });
  const urlField = page.getByLabel("Google Docs URL");
  await waitFor(
    "the new publication page",
    async () => {
      if (await isShown(urlField)) return true;
      const { pathname } = new URL(page.url());
      if (pathname === "/") {
        throw new StepError(
          `${options.username} can't create publications (can_create_publications is off).`,
        );
      }
      if (pathname.startsWith("/login")) {
        throw new StepError("The session was lost after logging in.");
      }
      return false;
    },
    30_000,
  );

  await waitForHydration(urlField);
  await urlField.fill(options.gdocUrl);
  await page.getByRole("button", { name: "Import" }).click();

  const errorToast = page.locator('[data-sonner-toast][data-type="error"]');
  await waitFor(
    "the import to finish",
    async () => {
      if (/^\/publications\/[^/]+\/edit$/.test(new URL(page.url()).pathname)) {
        return true;
      }
      if (await isShown(errorToast)) {
        throw new StepError(`Import failed: ${await errorToast.innerText()}`);
      }
      return false;
    },
    IMPORT_TIMEOUT,
  );
  console.log(`  Draft: ${page.url()}`);
}

async function waitForMedia(tracker: ImportTracker) {
  await waitFor(
    "imported media to finish uploading",
    async () => tracker.settled,
    SETTLE_TIMEOUT,
  );
}

/** The contributor row that links to `@username`. */
function contributorRow(details: Locator, username: string): Locator {
  return details
    .getByRole("link", { name: `@${username}`, exact: true })
    .locator(
      'xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " group ")][1]',
    );
}

async function setByline(row: Locator, inByline: boolean) {
  const toggle = row.getByRole("switch");
  const checked = (await toggle.getAttribute("aria-checked")) === "true";
  if (checked !== inByline) await toggle.click();
}

/**
 * Makes the draft's contributors exactly `desired`: removes anyone else, sets
 * each byline switch, and adds whoever is missing with their roles. Roles of
 * people already listed are left as the import set them.
 */
async function syncContributors(page: Page, desired: Contributor[]) {
  const details = page.getByRole("region", { name: "Details", exact: true });
  await details.waitFor();
  const expand = details.getByRole("button", { name: "Expand" });
  if (await isShown(expand)) await expand.click();

  const wanted = new Map(desired.map((c) => [c.username.toLowerCase(), c]));
  // Profile links in contributor rows, which are the rows with a byline switch.
  const listed = await details
    .locator(
      'div.group:has([role="switch"][aria-label$=" in the byline"]) a[href^="/users/"]',
    )
    .evaluateAll((links) =>
      links.map((link) => (link.textContent ?? "").replace(/^@/, "")),
    );

  for (const username of listed) {
    const row = contributorRow(details, username);
    const contributor = wanted.get(username.toLowerCase());
    if (contributor) {
      await setByline(row, contributor.inByline);
      continue;
    }
    console.log(`  Removing @${username}`);
    const label = await row.getByRole("switch").getAttribute("aria-label");
    const name = label?.match(/^Show (.*) in the byline$/)?.[1] ?? "";
    await row
      .getByRole("button", { name: `Remove ${name}`, exact: true })
      .filter({ visible: true })
      .click();
    await row.waitFor({ state: "detached", timeout: SAVE_TIMEOUT });
  }

  const present = new Set(listed.map((u) => u.toLowerCase()));
  const addButton = details.getByRole("button", { name: "Add contributor" });
  for (const contributor of desired) {
    if (present.has(contributor.username.toLowerCase())) continue;
    console.log(
      `  Adding @${contributor.username} (${contributor.roles.join(", ")}${contributor.inByline ? ", byline" : ""})`,
    );
    await addButton.click();
    await details
      .getByPlaceholder("Search contributors…")
      .fill(contributor.username);

    const listbox = page.getByRole("listbox");
    const option = listbox.getByRole("option", {
      name: new RegExp(`(^|\\s)@${escapeRegExp(contributor.username)}$`, "i"),
    });
    await waitFor(
      `@${contributor.username} in the user search`,
      async () => {
        if (await isShown(option)) return true;
        if (await isShown(listbox.getByText("No users found"))) {
          throw new StepError(`No user found for @${contributor.username}.`);
        }
        return false;
      },
      15_000,
    );
    await option.click();

    const roles = page.getByRole("dialog", { name: /^Add CRediT role for / });
    await roles.waitFor();
    for (const role of contributor.roles) {
      const checkbox = roles.getByRole("checkbox", { name: role, exact: true });
      if (!(await isShown(checkbox))) {
        throw new StepError(
          `"${role}" is not a CRediT role (for @${contributor.username}).`,
        );
      }
      await checkbox.check();
    }
    // Closing the roles picker saves the new contributor.
    await page.keyboard.press("Escape");

    const addError = details.locator('[role="alert"]');
    await waitFor(
      `@${contributor.username} to be saved`,
      async () => {
        if (await isShown(addError)) {
          throw new StepError(
            `Could not add @${contributor.username}: ${await addError.innerText()}`,
          );
        }
        return addButton.isEnabled();
      },
      SAVE_TIMEOUT,
    );
    if (contributor.inByline) {
      await setByline(
        contributorRow(details, contributor.username),
        contributor.inByline,
      );
    }
  }
}

/**
 * Sets the pub type to {@link PUB_TYPE} and adds the free tag {@link FREE_TAG},
 * keeping any other free tags the import set.
 */
async function setTags(page: Page) {
  const details = page.getByRole("region", { name: "Details", exact: true });
  await details.waitFor();

  const typeButton = details.getByRole("button", {
    name: /^(Choose a pub type|Pub type: .*)$/,
  });
  if (
    (await typeButton.getAttribute("aria-label")) !== `Pub type: ${PUB_TYPE}`
  ) {
    await typeButton.click();
    await page
      .getByRole("list", { name: "Pub types" })
      .getByRole("button", { name: PUB_TYPE, exact: true })
      .click();
    await details
      .getByRole("button", { name: `Pub type: ${PUB_TYPE}`, exact: true })
      .waitFor();
  }

  const removeFreeTag = details.getByRole("button", {
    name: `Remove tag: ${FREE_TAG}`,
    exact: true,
  });
  if (!(await isShown(removeFreeTag))) {
    const input = details.getByLabel("Add a tag");
    await input.fill(FREE_TAG);
    await input.press("Enter");
    await removeFreeTag.waitFor();
  }
}

/** Saves now instead of after the autosave debounce, and waits for the save. */
async function saveDraft(page: Page) {
  await page.keyboard.press("ControlOrMeta+s");
  // Let a pending autosave mark the draft as edited first.
  await page.waitForTimeout(1500);
  await waitFor(
    "the draft to save",
    () => releaseButton(page).isEnabled(),
    SAVE_TIMEOUT,
  );
}

/** Enabled once the draft is saved. */
function releaseButton(page: Page): Locator {
  return page
    .getByRole("region", { name: "Release", exact: true })
    .getByRole("button", { name: /^Release (publication|new version)…$/ });
}

/**
 * Checks that the draft could be released, without releasing it: opens the
 * release dialog and cancels it. Fails with the page's checklist if the draft
 * isn't ready.
 */
async function checkReady(page: Page) {
  await releaseButton(page).click();

  const dialog = page.getByRole("dialog");
  const tasks = page.getByRole("region", { name: /to fix before releasing/ });
  await waitFor(
    "the release dialog",
    async () => {
      if (await isShown(dialog)) return true;
      if (await isShown(tasks)) {
        throw new StepError(
          `The draft isn't ready to release:\n${await tasks.innerText()}`,
        );
      }
      return false;
    },
    15_000,
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await dialog.waitFor({ state: "hidden" });
}

async function saveFailure(
  context: BrowserContext,
  page: Page | undefined,
  outputDirectory: string,
) {
  mkdirSync(outputDirectory, { recursive: true });
  if (page) {
    await page
      .screenshot({
        path: join(outputDirectory, "failure.png"),
        fullPage: true,
      })
      .catch(() => {});
  }
  await context.tracing
    .stop({ path: join(outputDirectory, "trace.zip") })
    .catch(() => {});
  console.error(`
Screenshot and trace written to ${outputDirectory}
View the trace with: pnpm exec playwright show-trace ${join(outputDirectory, "trace.zip")}`);
}

async function main() {
  const options = await parseOptions();
  const outputDirectory = join(
    DATA_DIR,
    `${CURRENT_DATE}-create-pub`,
    CURRENT_TIME,
  );

  const browser = await chromium.launch({
    headless: !options.headed,
    slowMo: options.slowMo,
  });
  // Wide enough for the desktop layout of the contributor rows.
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  await routeBypass(context, options.origin);
  await defineNameHelper(context);
  await context.tracing.start({ screenshots: true, snapshots: true });
  const page = await context.newPage();
  page.setDefaultTimeout(30_000);
  const tracker = trackImports(page);

  try {
    console.log(`Creating a publication on ${options.origin}`);
    await step("Log in", () => logIn(page, options));
    await step("Import Google Doc", () => importDoc(page, options));
    await step("Wait for media", () => waitForMedia(tracker));
    if (options.contributors.length > 0) {
      await step("Set contributors", () =>
        syncContributors(page, options.contributors),
      );
    }

    await step("Set tags", () => setTags(page));
    await step("Save draft", () => saveDraft(page));
    await step("Check it's ready to release", () => checkReady(page));
    mkdirSync(outputDirectory, { recursive: true });
    const screenshot = join(outputDirectory, "success.png");
    await page.screenshot({ path: screenshot, fullPage: true });
    console.log(
      `\nThe draft is ready to release. Review it and release it from the edit page.\nScreenshot: ${screenshot}`,
    );
    await context.tracing.stop();
  } catch (error) {
    console.error(
      `\nFailed: ${error instanceof Error ? error.message : String(error)}`,
    );
    if (!(error instanceof StepError) && error instanceof Error) {
      console.error(error.stack);
    }
    await saveFailure(context, page, outputDirectory);
    process.exitCode = 1;
  } finally {
    if (tracker.created) {
      const id = tracker.created.publicationId.toLowerCase();
      console.log(`Edit page: ${options.origin}/publications/${id}/edit`);
    }
    for (const [name, ms] of timings) {
      console.log(`  ${name.padEnd(20)} ${(ms / 1000).toFixed(1)}s`);
    }
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(2);
});
