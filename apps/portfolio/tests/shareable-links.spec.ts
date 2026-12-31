import { expect, test } from "@playwright/test";

test("a project link selects the project and keeps its URL in sync with the gallery", async ({
  page,
}, testInfo) => {
  const response = await page.goto("/projects/apu-asc");
  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  await expect(page.locator("#projects").getByRole("heading", { name: "APU-ASC" })).toBeVisible();
  await expect(page).toHaveTitle("APU-ASC · Ryan Lau");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    /\/projects\/apu-asc$/,
  );
  await expect(page.getByRole("link", { name: "Project link: APU-ASC" })).toHaveAttribute(
    "href",
    "/projects/apu-asc",
  );

  const nextButton = testInfo.project.name.startsWith("mobile")
    ? page.getByRole("button", { name: "Next", exact: true })
    : page.getByRole("button", { name: "Next project" });
  await nextButton.click();
  await expect(page).toHaveURL(/\/projects\//);
  await expect(page.locator("#projects").getByRole("heading", { name: "APU-ASC" })).toHaveCount(0);
});

test("a milestone link selects its timeline filter and expands the item", async ({ page }) => {
  const response = await page.goto("/timeline/event-antibocor");
  expect(response?.status()).toBe(200);
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  const milestone = page.locator("#event-antibocor");
  await expect(milestone.getByRole("heading", { name: "AntiBocor" })).toBeVisible();
  await expect(
    milestone.getByText(/Built a synthetic examination leak investigation/),
  ).toBeVisible();
  await expect(milestone.getByRole("link", { name: "Milestone link: AntiBocor" })).toHaveAttribute(
    "href",
    "/timeline/event-antibocor",
  );
});

test("unknown shareable item IDs return the existing 404 page", async ({ page }) => {
  const response = await page.goto("/projects/unknown-project");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found." })).toBeVisible();
});
