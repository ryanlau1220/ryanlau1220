import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "../../tools/accessibility";

test("API reference meets automated accessibility checks", async ({ page }) => {
  await page.goto("/api/public/");
  await page.getByRole("button", { name: "Load interactive API reference" }).click();
  await expect(page.getByRole("region", { name: "Interactive API reference" })).toContainText(
    "Read the approved Diary knowledge index",
  );
  expect(await accessibilityViolations(page)).toEqual([]);
});
