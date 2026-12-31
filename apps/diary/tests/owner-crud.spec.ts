import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  type BrowserContext,
  expect,
  type Page,
  request as playwrightRequest,
  test,
} from "@playwright/test";
import { inspectPhoto } from "../src/lib/image-safety";
import {
  BASE_URL,
  OWNER_TOKEN,
  STRANGER_TOKEN,
  sessionCookie,
  sessionCookieValue,
} from "./helpers/session";

// The owner's whole write path, driven through the real UI against the built Worker, plus the same
// write request replayed by people who must be refused. The tests share one signed-in browser and
// run in order, so they use one browser project (the flow changes data).
// The test uses the normal 3D scene, and loading it can be slow with software WebGL on CI.
test.describe.configure({ mode: "serial", timeout: 120_000 });
test.skip(({ isMobile }) => isMobile, "State-changing flow; the desktop run covers it.");

const run = randomUUID().slice(0, 8);
const SLUG = `e2e-owner-${run}`;
const RENAMED = `e2e-renamed-${run}`;
const INTRUDER = `e2e-intruder-${run}`;
const CONTROL = `e2e-control-${run}`;
const PHOTO_WITH_EXIF = fileURLToPath(new URL("./fixtures/with-exif.jpg", import.meta.url));

interface CapturedCall {
  url: string;
  headers: Record<string, string>;
  body: string;
}

let context: BrowserContext;
let page: Page;
const serverFnCalls: CapturedCall[] = [];
let photoPath = "";

// A visitor's view of the site: no cookies. Each call uses a fresh, short-lived client (a long-lived
// one can reuse a connection the server has already closed) and a timeout, so a stall fails fast.
async function visit(path: string) {
  const client = await playwrightRequest.newContext({ baseURL: BASE_URL });
  try {
    const response = await client.get(path, { timeout: 20_000 });
    return { status: response.status(), headers: response.headers(), body: await response.body() };
  } finally {
    await client.dispose();
  }
}

async function status(path: string) {
  return (await visit(path)).status;
}

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1280, height: 860 } });
  await context.addCookies([sessionCookie(OWNER_TOKEN)]);
  page = await context.newPage();
  page.on("dialog", (dialog) => void dialog.accept());
  page.on("request", (request) => {
    const body = request.postData();
    if (request.method() === "POST" && request.url().includes("_serverFn") && body) {
      serverFnCalls.push({ url: request.url(), headers: request.headers(), body });
    }
  });
});

test.afterAll(async () => {
  await context?.close();
});

test("the owner sees the writing controls", async () => {
  await page.goto("/");
  await page.waitForSelector(".loading-candle[data-done='true']", { timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Write a page" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
});

test("the owner writes a page with a photo, and its location data is stripped", async () => {
  // Guard the fixture itself: it must really contain EXIF, or the stripping check proves nothing.
  expect(inspectPhoto(new Uint8Array(readFileSync(PHOTO_WITH_EXIF)))?.hasMetadata).toBe(true);

  await page.getByRole("button", { name: "Write a page" }).click();
  const editor = page.getByRole("dialog", { name: "Write a new page" });
  await editor.getByLabel("Title", { exact: true }).fill(`E2E ${run}`);
  await editor.getByLabel("Date", { exact: true }).fill("2026-11-20");
  await editor.getByLabel("Event name", { exact: true }).fill("E2E Event");
  await editor.getByLabel(/Link name/).fill(SLUG);
  await editor.getByLabel(/Key takeaways/).fill("First lesson\n\nSecond lesson");
  await editor.getByLabel("How I felt", { exact: true }).fill("Curious");
  await editor.getByLabel(/Tags/).fill("E2E, testing, e2e");
  await editor.getByLabel(/^Links/).fill("Slides | https://example.com/slides");
  await editor.locator('input[type="file"][multiple]').setInputFiles(PHOTO_WITH_EXIF);
  await editor.getByLabel(/Describe the new photos/).fill("E2E photo");
  await editor.getByRole("button", { name: "Save page" }).click();

  // If saving fails, report what the editor said instead of a bare timeout.
  await page.waitForURL(`${BASE_URL}/${SLUG}`, { timeout: 60_000 }).catch(async (cause) => {
    const said = (await editor.getByRole("alert").allInnerTexts()).join(" | ");
    throw new Error(`Saving the page did not finish. The editor said: ${said || "(nothing)"}`, {
      cause,
    });
  });

  const article = page.locator("article");
  await expect(page.locator("#entry-title")).toHaveText(`E2E ${run}`);
  await expect(article).toContainText("Second lesson");
  await expect(article).toContainText("Curious");
  await expect(article.getByRole("link", { name: "Slides" })).toHaveAttribute(
    "href",
    "https://example.com/slides",
  );
  // Tags are normalized: lower-cased and de-duplicated.
  await expect(article.getByRole("button", { name: "#e2e" })).toHaveCount(1);

  const photo = article.locator("img").first();
  await expect(photo).toHaveAttribute("alt", "E2E photo");
  photoPath = (await photo.getAttribute("src")) ?? "";
  expect(photoPath).toMatch(/^\/photos\/entries\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/);

  expect(await status(`/${SLUG}`)).toBe(404);
  expect(await status(photoPath)).toBe(404);
  expect(await status(`/og?entry=${SLUG}`)).toBe(404);
  expect((await visit("/rss.xml")).body.toString()).not.toContain(`/${SLUG}</link>`);

  const knowledgePath = `/knowledge/${photoPath.split("/")[3]}.md`;
  expect(await status(knowledgePath)).toBe(404);
  const elapsedMs = await publishSavedPage({ includeAgent: true, knowledgePath });
  await test.info().attach("publication-latency", {
    contentType: "application/json",
    body: JSON.stringify({
      schemaVersion: 1,
      environment: "local built Diary Worker",
      destination: "public Diary OKF",
      elapsedMs,
    }),
  });
  const concept = await visit(knowledgePath);
  expect(concept.body.toString()).toContain('type: "DiaryEntry"');
  expect(concept.body.toString()).toContain("Second lesson");
  expect(concept.body.toString()).not.toContain(photoPath);
  expect(concept.headers["cache-control"]).toContain("no-store");

  const stored = await visit(photoPath);
  expect(stored.status).toBe(200);
  expect(stored.headers["content-type"]).toBe("image/jpeg");
  expect(stored.headers["cache-control"]).toContain("no-store");
  expect(inspectPhoto(new Uint8Array(stored.body))?.hasMetadata).toBe(false);

  // Anyone can now read the page, and it is in the feed.
  expect(await status(`/${SLUG}`)).toBe(200);
  expect((await visit("/rss.xml")).body.toString()).toContain(`/${SLUG}</link>`);
});

test("the owner can reopen a saved photo review while the review stays private", async () => {
  const knowledgePath = `/knowledge/${photoPath.split("/")[3]}.md`;
  await page.getByRole("button", { name: "Edit page" }).click();
  const edit = page.getByRole("dialog", { name: "Edit this page" });
  await edit.getByRole("button", { name: "Review photo notes" }).click();
  await edit
    .getByRole("textbox", { name: "Transcribed text", exact: true })
    .fill("Reviewed private transcription");
  await edit
    .getByLabel("Suggested summary", { exact: true })
    .fill("Reviewed private interpretation");
  await edit.getByRole("button", { name: "Save private review", exact: true }).click();
  await expect(edit.getByText("Review saved.", { exact: true })).toBeVisible();
  await edit.getByRole("button", { name: "Close photo notes" }).click();
  await edit.getByRole("button", { name: "Review photo notes" }).click();
  await expect(edit.getByRole("textbox", { name: "Transcribed text", exact: true })).toHaveValue(
    "Reviewed private transcription",
  );
  const summary = edit.getByRole("textbox", { name: "Suggested summary", exact: true });
  await expect(summary).toHaveValue("Reviewed private interpretation");
  await summary.fill("  Reviewed private interpretation  ");
  await edit.getByRole("button", { name: "Save review and add summary to draft" }).click();
  await expect(
    edit.getByText("Review saved. Save the page to keep the summary in its draft."),
  ).toBeVisible({ timeout: 30_000 });
  await expect(edit.getByRole("textbox", { name: "Notes", exact: true })).toHaveValue(
    "Reviewed private interpretation",
  );
  expect((await visit(knowledgePath)).body.toString()).not.toContain("Reviewed private");
  expect((await visit(`/${SLUG}`)).body.toString()).not.toContain("Reviewed private");
  await edit.getByRole("button", { name: "Close the editor" }).click();
});

async function publishSavedPage({
  includeAgent = false,
  knowledgePath,
}: {
  includeAgent?: boolean;
  knowledgePath?: string;
} = {}) {
  await page.getByRole("button", { name: "Edit page" }).click();
  const editor = page.getByRole("dialog", { name: "Edit this page" });
  await editor.getByLabel("Public Diary").check();
  if (includeAgent) await editor.getByLabel("Agent", { exact: true }).check();
  const started = performance.now();
  await editor.getByRole("button", { name: "Publish saved revision" }).click();
  if (knowledgePath) await expect.poll(() => status(knowledgePath)).toBe(200);
  const elapsedMs = Math.round(performance.now() - started);
  await expect(editor.getByText("The saved revision is approved.")).toBeVisible();
  if (includeAgent) {
    await editor.getByRole("button", { name: "Revoke Agent" }).click();
    await expect(editor.getByLabel("Agent", { exact: true })).not.toBeChecked();
    expect(await status(`/${SLUG}`)).toBe(200);
  }
  await editor.getByRole("button", { name: "Close the editor" }).click();
  return elapsedMs;
}

test("the editor rejects a duplicate link name, a reserved one, and an unsafe link", async () => {
  await page.getByRole("button", { name: "Edit page" }).click();
  const editor = page.getByRole("dialog", { name: "Edit this page" });
  const save = editor.getByRole("button", { name: "Save page" });
  const alert = editor.getByRole("alert");

  await editor.getByLabel(/Link name/).fill("placeholder-event");
  await save.click();
  await expect(alert).toContainText("already uses that link name");

  await editor.getByLabel(/Link name/).fill("login");
  await save.click();
  await expect(alert).toContainText("reserved");

  await editor.getByLabel(/Link name/).fill(SLUG);
  await editor.getByLabel(/^Links/).fill("Bad | javascript:alert(1)");
  await save.click();
  await expect(alert).toContainText("http");

  await editor.getByRole("button", { name: "Close the editor" }).click();
  await expect(editor).toHaveCount(0);
});

test("the owner renames the page and removes its photo", async () => {
  await page.getByRole("button", { name: "Edit page" }).click();
  const editor = page.getByRole("dialog", { name: "Edit this page" });
  await editor.getByLabel("Title", { exact: true }).fill(`E2E renamed ${run}`);
  await editor.getByLabel(/Link name/).fill(RENAMED);
  await editor.getByRole("button", { name: "remove" }).click();
  // Removing a photo must not close the editor or lose what was typed.
  await expect(editor).toBeVisible();
  await expect(editor.getByLabel("Title", { exact: true })).toHaveValue(`E2E renamed ${run}`);
  expect(await status(photoPath)).toBe(200);

  await editor.getByRole("button", { name: "Save page" }).click();
  await page.waitForURL(`${BASE_URL}/${RENAMED}`, { timeout: 60_000 });
  await expect(page.locator("#entry-title")).toHaveText(`E2E renamed ${run}`);
  await expect(page.locator("article img")).toHaveCount(0);
  expect(await status(`/${SLUG}`)).toBe(200);
  expect(await status(`/${RENAMED}`)).toBe(404);
  await publishSavedPage();
  expect(await status(`/${SLUG}`)).toBe(404);
  expect(await status(photoPath)).toBe(404);
  expect(await status(`/${RENAMED}`)).toBe(200);

  await page.getByRole("button", { name: "Edit page" }).click();
  const publicationEditor = page.getByRole("dialog", { name: "Edit this page" });
  await publicationEditor.getByRole("button", { name: "Revoke all publication" }).click();
  await expect(publicationEditor.getByText("This draft is private.")).toBeVisible();
  expect(await status(`/${RENAMED}`)).toBe(404);
  expect(await status(`/og?entry=${RENAMED}`)).toBe(404);
  expect(await status(`/knowledge/${photoPath.split("/")[3]}.md`)).toBe(404);
  expect((await visit("/rss.xml")).body.toString()).not.toContain(`/${RENAMED}</link>`);
  await publicationEditor.getByRole("button", { name: "Close the editor" }).click();
});

test("the same write request is refused for a visitor and a signed-in non-owner", async () => {
  const createCall = serverFnCalls.find(
    (call) => call.body.includes(SLUG) && !call.headers["content-type"]?.includes("multipart"),
  );
  expect(createCall, "the create request captured from the UI").toBeDefined();

  // (Cross-site requests are covered in csrf-last.spec.ts, which must run after everything else.)
  const replay = async (slug: string, token: string | null) => {
    const headers: Record<string, string> = { origin: BASE_URL };
    for (const [name, value] of Object.entries(createCall!.headers)) {
      if (name === "content-type" || name.startsWith("x-")) headers[name] = value;
    }
    if (token) headers.cookie = `better-auth.session_token=${sessionCookieValue(token)}`;
    const client = await playwrightRequest.newContext({ baseURL: BASE_URL });
    try {
      const response = await client.fetch(createCall!.url, {
        method: "POST",
        headers,
        data: createCall!.body.replaceAll(SLUG, slug),
        maxRedirects: 0,
      });
      return await response.text();
    } finally {
      await client.dispose();
    }
  };

  // A visitor and a signed-in non-owner both reach the app, which refuses them with its own error.
  for (const [who, token] of [
    ["a visitor", null],
    ["a non-owner", STRANGER_TOKEN],
  ] as const) {
    const refused = await replay(INTRUDER, token);
    expect(refused, `${who} must be refused by the app`).toContain("Not found.");
    expect(refused, `${who} must not receive the created page`).not.toContain('"slug"');
  }
  expect(
    (await page.request.get(`/${INTRUDER}`)).status(),
    "refused requests must create nothing",
  ).toBe(404);

  // Control: the identical request from the owner on the real origin does work, so the refusals
  // above are about who sent it and not about a malformed replay.
  const allowed = await replay(CONTROL, OWNER_TOKEN);
  expect(allowed).toContain('"slug"');
  expect(await status(`/${CONTROL}`)).toBe(404);
  expect((await page.request.get(`/${CONTROL}`)).status()).toBe(200);
});

test("the owner deletes the pages, and the original entry is untouched", async () => {
  for (const slug of [RENAMED, CONTROL]) {
    await page.goto(`/${slug}`);
    // The visible server-rendered article can precede hydration and its click handlers.
    await page.waitForSelector(".loading-candle[data-done='true']", { timeout: 60_000 });
    await Promise.all([
      page.waitForURL(`${BASE_URL}/`, { timeout: 20_000 }),
      page.getByRole("button", { name: "Tear out page" }).click(),
    ]);
    expect((await page.request.get(`/${slug}`)).status()).toBe(404);
    expect(await status(`/${slug}`)).toBe(404);
  }
  expect(await status("/placeholder-event")).toBe(200);
  const feed = (await visit("/rss.xml")).body.toString();
  expect(feed).toContain("/placeholder-event</link>");
  expect(feed).not.toContain(`e2e-`);
});
