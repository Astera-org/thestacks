import { expect, type Page, test } from "@playwright/test";
import { isTestUserConfigured } from "@/utils";
import { LoginPage } from "@/e2e/models/login-page";
import { SettingsPage } from "@/e2e/models/settings-page";

// Endpoint the "link" button posts to (Better Auth's generic-oauth plugin).
const ORCID_LINK_ENDPOINT = "**/api/auth2/oauth2/link";

// A stable, reserved domain (RFC 2606) used as a fake redirect target. The
// route below intercepts it too, so the test never makes a real network
// request to it or to ORCID.
const MOCK_ORCID_REDIRECT_URL = "https://example.com/mock-orcid-redirect";

/**
 * Logs in and navigates to the profile view of the account settings page.
 *
 * The signed-in user is loaded on the server, so the browser can't mock its
 * `orcid`; these tests rely on the shared test account having no ORCID iD
 * linked, and skip otherwise. How a linked iD is shown is covered by
 * `ProfileSettingsForm.test.tsx` in the frontend.
 */
async function loginAndOpenUnlinkedProfileSettings(
  page: Page,
  settingsPage: SettingsPage,
) {
  const loginPage = new LoginPage(page);
  await loginPage.goto();
  await loginPage.login();

  await settingsPage.goto();
  await settingsPage.goToProfileView();

  await expect(settingsPage.orcidButton).toBeVisible();
  const linkedProfileUrl = await settingsPage.orcidButton.getAttribute("href");
  test.skip(
    linkedProfileUrl !== null,
    "The test account already has an ORCID iD linked.",
  );
}

test.describe("ORCID linking", () => {
  // Skip all tests in this describe block if credentials are not set.
  test.skip(
    !isTestUserConfigured(),
    "Skipping ORCID linking tests: test user credentials are not configured.",
  );

  let settingsPage: SettingsPage;

  test.beforeEach(async ({ page }) => {
    settingsPage = new SettingsPage(page);
  });

  test("redirects to the URL returned by the link request", async ({
    page,
  }) => {
    await loginAndOpenUnlinkedProfileSettings(page, settingsPage);

    await expect(settingsPage.orcidButton).toHaveText("Link ORCID iD");
    await expect(settingsPage.orcidButton).toBeEnabled();

    // Mock the ORCID linking response instead of hitting the real backend/ORCID.
    await page.route(ORCID_LINK_ENDPOINT, async (route) => {
      await route.fulfill({
        json: { url: MOCK_ORCID_REDIRECT_URL, redirect: true },
      });
    });
    await page.route(MOCK_ORCID_REDIRECT_URL, async (route) => {
      await route.fulfill({
        contentType: "text/html",
        body: "<html><body>Mock ORCID redirect target.</body></html>",
      });
    });

    await settingsPage.orcidButton.click();
    await page.waitForURL(MOCK_ORCID_REDIRECT_URL);
  });

  test("shows an error toast and re-enables the button when linking fails", async ({
    page,
  }) => {
    await loginAndOpenUnlinkedProfileSettings(page, settingsPage);

    await page.route(ORCID_LINK_ENDPOINT, async (route) => {
      await route.fulfill({
        status: 400,
        json: { message: "Mock ORCID link failure" },
      });
    });

    await settingsPage.orcidButton.click();

    await expect(page.getByText("Mock ORCID link failure")).toBeVisible();
    await expect(settingsPage.orcidButton).toBeEnabled();
    await expect(settingsPage.orcidButton).toHaveText("Link ORCID iD");
  });
});
