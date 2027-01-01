import { expect, test } from "@playwright/test";

test.skip(process.env.VISUAL !== "1", "Visual checks run in the pinned Playwright container.");

test("API reference shell", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
  await page.goto("/api/public/");
  await page.getByRole("button", { name: "Load interactive API reference" }).click();
  await expect(page.getByRole("region", { name: "Interactive API reference" })).toContainText(
    "Read the approved Diary knowledge index",
  );
  await page.mouse.move(0, 0);
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("api-reference.png", { animations: "disabled" });
});
