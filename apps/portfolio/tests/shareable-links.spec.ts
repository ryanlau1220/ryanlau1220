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
  await expect(async () => {
    const placement = await page.locator("#projects .project-detail-card").evaluate((card) => {
      const bounds = card.getBoundingClientRect();
      const stageTop = document
        .querySelector("#projects .project-detail-stage")
        ?.getBoundingClientRect().top;
      return {
        top: bounds.top,
        center: (bounds.top + bounds.bottom) / 2,
        stageTop,
        viewportHeight: innerHeight,
      };
    });
    if (testInfo.project.name.startsWith("mobile")) {
      expect(placement.stageTop).toBeGreaterThan(64);
      expect(placement.top).toBeLessThan(placement.viewportHeight / 2);
    } else {
      expect(Math.abs(placement.center - placement.viewportHeight / 2)).toBeLessThan(80);
    }
  }).toPass();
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

test("a shared education milestone opens in view", async ({ page }, testInfo) => {
  await page.goto("/timeline/edu-bsc");
  await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
  const card = page.locator("#edu-bsc .group").first();
  await expect(
    card.getByRole("heading", { name: "BSc (Hons) Software Engineering" }),
  ).toBeVisible();
  await expect(async () => {
    const placement = await card.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      const headerHeight = document.querySelector("header")?.getBoundingClientRect().height ?? 64;
      return {
        top: bounds.top,
        centerX: (bounds.left + bounds.right) / 2,
        centerY: (bounds.top + bounds.bottom) / 2,
        viewportWidth: innerWidth,
        viewportHeight: innerHeight,
        headerHeight,
      };
    });
    expect(placement.top).toBeGreaterThanOrEqual(placement.headerHeight - 4);
    if (!testInfo.project.name.startsWith("mobile")) {
      expect(Math.abs(placement.centerX - placement.viewportWidth / 2)).toBeLessThan(60);
      expect(Math.abs(placement.centerY - placement.viewportHeight / 2)).toBeLessThan(100);
    }
  }).toPass();
});

test("shared items stay in place with fallback section animations", async ({ page }) => {
  await page.addInitScript(() => {
    const supports = CSS.supports.bind(CSS);
    Object.defineProperty(CSS, "supports", {
      value: (condition: string, value?: string) =>
        condition.includes("animation-timeline")
          ? false
          : value === undefined
            ? supports(condition)
            : supports(condition, value),
    });
  });
  for (const [path, selector] of [
    ["/projects/apu-asc", "#projects .project-detail-card"],
    ["/timeline/edu-bsc", "#edu-bsc"],
  ] as const) {
    await page.goto(path);
    await expect(page.locator('[data-app-ready="true"]')).toBeVisible();
    await page.waitForTimeout(500);
    const before = await page
      .locator(selector)
      .evaluate((element) => element.getBoundingClientRect().top);
    await page.waitForTimeout(500);
    const after = await page
      .locator(selector)
      .evaluate((element) => element.getBoundingClientRect().top);
    expect(Math.abs(after - before)).toBeLessThan(2);
  }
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
