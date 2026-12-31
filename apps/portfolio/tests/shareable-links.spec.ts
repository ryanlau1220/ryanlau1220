import { expect, test } from "@playwright/test";

test("a project link selects the project and copies without navigation", async ({
  page,
  context,
}, testInfo) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const response = await page.goto("/projects/apu-asc");
  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await expect(page.locator("#projects").getByRole("heading", { name: "APU-ASC" })).toBeVisible();
  await expect(page).toHaveTitle("APU-ASC · Ryan Lau");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/projects\/apu-asc$/,
  );
  await page.evaluate(() => {
    (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker = true;
  });
  const copy = page.getByRole("button", { name: "Copy link to APU-ASC" });
  await copy.click();
  await expect(page.getByRole("button", { name: "Copied link to APU-ASC" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/projects/apu-asc", page.url()).href,
  );
  expect(
    await page.evaluate(
      () => (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker,
    ),
  ).toBe(true);
  await expect(page).toHaveURL(/\/projects\/apu-asc$/);

  const nextButton = testInfo.project.name.startsWith("mobile")
    ? page.getByRole("button", { name: "Next", exact: true })
    : page.getByRole("button", { name: "Next project" });
  await nextButton.click();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(page.locator("#projects").getByRole("heading", { name: "APU-ASC" })).toHaveCount(0);
});

test("a milestone link selects its timeline item and copies without navigation", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const response = await page.goto("/timeline/event-antibocor");
  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  const milestone = page.locator("#event-antibocor");
  await expect(milestone.getByRole("heading", { name: "AntiBocor" })).toBeVisible();
  await expect(
    milestone.getByText(/Built a synthetic examination leak investigation/),
  ).toBeVisible();
  await milestone.getByRole("button", { name: "Copy link to AntiBocor" }).click();
  await expect(milestone.getByRole("button", { name: "Copied link to AntiBocor" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/timeline/event-antibocor", page.url()).href,
  );
  await expect(page).toHaveURL(/\/timeline\/event-antibocor$/);
});

test("the project card copies its deep link from the homepage without reloading", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/#projects");
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await expect(page.locator("#projects").getByRole("heading", { name: "AntiBocor" })).toBeVisible();
  await page.evaluate(() => {
    (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker = true;
  });
  await page.getByRole("button", { name: "Copy link to AntiBocor" }).click();
  await expect(page.getByRole("button", { name: "Copied link to AntiBocor" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
    new URL("/projects/antibocor", page.url()).href,
  );
  expect(
    await page.evaluate(
      () => (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker,
    ),
  ).toBe(true);
  await expect(page).toHaveURL(/\/#projects$/);
});

test("section navigation from a shared project stays in the app", async ({ page }, testInfo) => {
  await page.goto("/projects/apu-asc");
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await page.evaluate(() => {
    (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker = true;
  });
  if (testInfo.project.name.startsWith("mobile")) {
    await page.getByRole("button", { name: "Open navigation menu" }).click();
  }
  await page.getByRole("navigation").getByRole("link", { name: "Projects" }).click();
  await expect(page).toHaveURL(/\/#projects$/);
  await expect(page.locator("#projects").getByRole("heading", { name: "AntiBocor" })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker,
    ),
  ).toBe(true);
  await page.getByRole("link", { name: "Ryan Lau." }).click();
  await expect(page).toHaveURL(/\/#home$/);
  expect(
    await page.evaluate(
      () => (window as typeof window & { sharePageMarker?: boolean }).sharePageMarker,
    ),
  ).toBe(true);
});

test("unknown shareable item IDs return the existing 404 page", async ({ page }) => {
  const response = await page.goto("/projects/unknown-project");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found." })).toBeVisible();
});
