import { expect, test } from "@playwright/test";

test("mobile visitor opens a published entry", async ({ page }) => {
  await page.goto("/");
  const entry = page.getByRole("link", { name: /Placeholder Event/ }).first();
  await expect(entry).toHaveAttribute("href", "/placeholder-event");
  await page.goto("/placeholder-event");
  await expect(page.getByRole("heading", { name: "Placeholder Event" })).toBeVisible();
});
