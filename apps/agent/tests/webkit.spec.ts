import { expect, test } from "@playwright/test";

test("mobile visitor can open the chat", async ({ page }) => {
  await page.route("**/api/config", (route) => route.fulfill({ json: { turnstileSiteKey: "" } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Hello World/ })).toBeVisible();
  await expect(
    page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }),
  ).toBeVisible();
});
