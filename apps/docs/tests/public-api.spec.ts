import { expect, test } from "@playwright/test";

test("opens the styled reference and exposes the generated public contract", async ({ page }) => {
  const errors: string[] = [];
  const styles: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (/\/_astro\/style\..*\.css/.test(request.url())) styles.push(request.url());
  });
  await page.goto("/architecture/overview/");
  await page.getByRole("link", { name: "public OpenAPI reference" }).click();
  const download = page.getByRole("link", { name: "Download the OpenAPI document" });
  await expect(download).toHaveAttribute("href", "/openapi.json");
  const response = await page.request.get("/openapi.json");
  expect(response.ok()).toBeTruthy();
  const spec = await response.json();
  expect(spec.paths["/knowledge/index.md"].get).toBeTruthy();
  expect(spec.paths["/api/guestbook"].post).toBeTruthy();
  expect(spec.paths["/api/ag-ui"].post).toBeTruthy();
  expect(spec.paths["/api/benchmarks/agent-keyword-retrieval"].get).toBeTruthy();

  const button = page.getByRole("button", { name: "Load interactive API reference" });
  expect(styles).toHaveLength(0);
  await button.focus();
  await page.keyboard.press("Enter");
  const reference = page.getByRole("region", { name: "Interactive API reference" });
  await expect(reference.getByText("Read the approved Diary knowledge index")).toBeVisible();
  await expect(button).toBeHidden();
  await expect(reference).toBeFocused();
  expect(styles).toHaveLength(1);
  const icon = reference.locator("svg.scalar-icon").first();
  expect(await icon.evaluate((element) => getComputedStyle(element).width)).toBe("24px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
  expect(errors).toEqual([]);
});

test("offers a retry and the OpenAPI download when the document fails", async ({ page }) => {
  await page.route(
    "**/openapi.json",
    (route) => route.fulfill({ status: 503, body: "Unavailable" }),
    {
      times: 1,
    },
  );
  await page.goto("/api/public/");
  const button = page.getByRole("button", { name: "Load interactive API reference" });
  await button.click();
  await expect(page.getByRole("status")).toContainText("could not load");
  await expect(button).toBeEnabled();
  await expect(page.getByRole("link", { name: "Download the OpenAPI document" })).toBeVisible();
  await button.click();
  await expect(page.getByRole("region", { name: "Interactive API reference" })).toContainText(
    "Read the approved Diary knowledge index",
  );
});

test("offers a retry when the reference stylesheet fails", async ({ page }) => {
  await page.route("**/_astro/style.*.css", (route) => route.abort(), { times: 1 });
  await page.goto("/api/public/");
  const button = page.getByRole("button", { name: "Load interactive API reference" });
  await button.click();
  await expect(page.getByRole("status")).toContainText("could not load");
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.getByRole("region", { name: "Interactive API reference" })).toContainText(
    "Read the approved Diary knowledge index",
  );
});

test("keeps the OpenAPI document available without JavaScript", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/api/public/");
  await expect(page.getByRole("link", { name: "Download the OpenAPI document" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Load interactive API reference" })).toBeHidden();
  await context.close();
});
