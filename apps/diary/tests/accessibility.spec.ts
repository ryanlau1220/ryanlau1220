import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "../../tools/accessibility";
import { OWNER_TOKEN, sessionCookie } from "./helpers/session";

test("published entry meets automated accessibility checks", async ({ page }) => {
  await page.goto("/placeholder-event");
  await expect(page.getByRole("heading", { name: "Placeholder Event" })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
});

test("owner editor meets automated accessibility checks", async ({ page, context }) => {
  await context.addCookies([sessionCookie(OWNER_TOKEN)]);
  await page.goto("/");
  await page.waitForSelector(".loading-candle[data-done='true']", { timeout: 60_000 });
  await page.getByRole("button", { name: "Write a page" }).click();
  await expect(page.getByRole("dialog", { name: "Write a new page" })).toBeVisible();
  expect(await accessibilityViolations(page, 'form[role="dialog"]')).toEqual([]);
});
