import { expect, type Page, test } from "@playwright/test";

const source = {
  id: "resume-4",
  title: "Resume",
  section: "Work experience",
  url: "https://example.com/resume",
  content: "Approved evidence.",
  hash: "123",
};
const event = {
  id: "retrieval",
  type: "retrieval",
  label: "Retrieve evidence",
  status: "completed",
  elapsedMs: 4,
  detail: "1 source",
};
const answer = {
  answer: "The agent returned a supported answer.",
  citations: [source],
  evidence: [source],
  model: "test-model",
  elapsedMs: 9,
  grounded: true,
  events: [event],
};
const sse = `event: status\ndata: ${JSON.stringify(event)}\n\nevent: result\ndata: ${JSON.stringify(answer)}\n\n`;

async function mockVerification(page: Page) {
  await page.route("**/api/config", (route) =>
    route.fulfill({ json: { turnstileSiteKey: "test-site" } }),
  );
  await page.route("https://challenges.cloudflare.com/turnstile/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `let turnstileOptions;window.turnstile={render(_container, options){turnstileOptions=options;setTimeout(()=>options.callback('test-token'),0);return 'test-widget'},reset(){setTimeout(()=>turnstileOptions.callback('test-token'),0)}};`,
    }),
  );
}

test("streams an answer and displays real trace and source links", async ({ page }, testInfo) => {
  await mockVerification(page);
  await page.route("**/api/chat", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: sse }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  await expect(page.getByRole("link", { name: /Resume · Work experience/ })).toHaveAttribute(
    "href",
    source.url,
  );
  await page.reload();
  await expect(page.getByText(answer.answer)).toBeVisible();
  const otherTab = await page.context().newPage();
  await mockVerification(otherTab);
  await otherTab.goto("/");
  await expect(otherTab.getByText(answer.answer)).toHaveCount(0);
  await otherTab.close();
  if (testInfo.project.name === "chromium") {
    await expect(page.getByRole("button", { name: /Retrieve evidence/ })).toBeVisible();
    await page.getByRole("button", { name: /Retrieve evidence/ }).click();
    await expect(page.getByRole("link", { name: /Resume Work experience/ })).toHaveAttribute(
      "href",
      source.url,
    );
    await page.getByRole("tab", { name: "Request" }).click();
    await expect(
      page.getByText("Internal instructions are not displayed.", { exact: false }),
    ).toBeVisible();
  }
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
    .toBe(true);
  await page.getByRole("button", { name: "New chat" }).click();
  await expect(page.getByRole("heading", { name: /Hello World/ })).toBeVisible();
  await expect(page.getByText(answer.answer)).toHaveCount(0);
});

test("shows errors and retries without duplicating the question", async ({ page }) => {
  await mockVerification(page);
  let calls = 0;
  await page.route("**/api/chat", (route) => {
    calls++;
    return calls === 1
      ? route.fulfill({ status: 503, json: { error: "Temporarily unavailable" } })
      : route.fulfill({ status: 200, contentType: "text/event-stream", body: sse });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByRole("alert")).toContainText("Temporarily unavailable");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  await expect(page.locator(".message.user .message-content")).toHaveText([
    "What did Ryan do at First Pavilion?",
  ]);
});

test("retains failed stream progress until a retry succeeds", async ({ page }) => {
  await mockVerification(page);
  let calls = 0;
  const failure = {
    id: "generation",
    type: "model",
    label: "Generate answer",
    status: "failed",
    detail: "Model unavailable",
    elapsedMs: 20,
  };
  await page.route("**/api/chat", (route) => {
    calls++;
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body:
        calls === 1
          ? `event: status\ndata: ${JSON.stringify(failure)}\n\nevent: error\ndata: {"error":"Model failed"}\n\n`
          : sse,
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByRole("alert")).toContainText("Model failed");
  await expect(page.getByRole("list", { name: "Progress" })).toContainText("Model unavailable");
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  await expect(page.getByRole("list", { name: "Progress" })).toHaveCount(0);
});

test("stops an in-flight response without showing an answer", async ({ page }) => {
  await mockVerification(page);
  await page.route("**/api/chat", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await route
      .fulfill({ status: 200, contentType: "text/event-stream", body: sse })
      .catch(() => undefined);
  });
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await page.getByRole("button", { name: "Stop response" }).click();
  await expect(page.getByRole("alert")).toContainText("Response stopped");
  await expect(page.getByText(answer.answer)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send question" })).toBeVisible();
});
