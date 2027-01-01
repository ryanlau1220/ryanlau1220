import { expect, test } from "@playwright/test";

test.skip(process.env.VISUAL !== "1", "Visual checks run in the pinned Playwright container.");

test("chat answer shell", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: "light" });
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
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText("A supported answer.")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expect(page).toHaveScreenshot("agent-chat.png", { animations: "disabled" });
});
