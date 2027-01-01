import { expect, test } from "@playwright/test";

test("mobile visitor opens the interactive API reference", async ({ page }) => {
  await page.goto("/api/public/");
  await page.getByRole("button", { name: "Load interactive API reference" }).click();
  await expect(page.getByRole("region", { name: "Interactive API reference" })).toContainText(
    "Read the approved Diary knowledge index",
  );
});
