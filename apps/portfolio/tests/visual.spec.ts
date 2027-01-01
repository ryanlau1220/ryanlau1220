import { expect, test } from "@playwright/test";

test.skip(process.env.VISUAL !== "1", "Visual checks run in the pinned Playwright container.");

test("projects shell", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator(".landing-reveal")).toBeHidden();
  await page.locator("#projects").scrollIntoViewIfNeeded();
  await expect(page.getByRole("heading", { level: 3, name: "AntiBocor" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("portfolio-projects.png", {
    animations: "disabled",
    mask: [page.locator("canvas")],
  });
});
