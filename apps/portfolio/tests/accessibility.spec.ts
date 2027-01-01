import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "../../tools/accessibility";

test("home and guestbook meet automated accessibility checks", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await expect(page.locator(".landing-reveal")).toBeHidden();
  expect(await accessibilityViolations(page, "#home")).toEqual([]);
  await page.getByRole("button", { name: /Open guestbook/ }).click();
  await expect(page.getByRole("dialog", { name: /guestbook/i })).toBeVisible();
  expect(await accessibilityViolations(page, "dialog[open]")).toEqual([]);
});
