import { expect, test } from "@playwright/test";
import { accessibilityViolations } from "../../tools/accessibility";

test("chat meets automated accessibility checks", async ({ page }) => {
  await page.route("**/api/config", (route) =>
    route.fulfill({ json: { turnstileSiteKey: "test-site" } }),
  );
  await page.route("https://challenges.cloudflare.com/turnstile/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: "window.turnstile={render(_c,o){o.callback('test-token');return 'test'},reset(){}}",
    }),
  );
  await page.route("**/api/ag-ui", (route) =>
    route.fulfill({
      json: {
        answer: "A supported answer.",
        citations: [],
        evidence: [],
        model: "fixture",
        elapsedMs: 1,
        grounded: true,
        events: [],
      },
    }),
  );
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Hello World/ })).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText("A supported answer.")).toBeVisible();
  expect(await accessibilityViolations(page)).toEqual([]);
});
