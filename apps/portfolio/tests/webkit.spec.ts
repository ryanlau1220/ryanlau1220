import { expect, test } from "@playwright/test";

test("mobile navigation opens the guestbook", async ({ page }) => {
  // WebKit upgrades loopback assets to HTTPS; the isolated preview server is HTTP-only.
  await page.route("http://127.0.0.1:3100/", async (route) => {
    const response = await route.fetch();
    const headers = response.headers();
    headers["content-security-policy"] = headers["content-security-policy"].replace(
      /;\s*upgrade-insecure-requests/,
      "",
    );
    await route.fulfill({ response, headers });
  });
  await page.goto("/");
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Ryan Lau Jun Hong");
  await page.getByRole("button", { name: /Open guestbook/ }).click();
  await expect(page.getByRole("dialog", { name: /guestbook/i })).toBeVisible();
});
