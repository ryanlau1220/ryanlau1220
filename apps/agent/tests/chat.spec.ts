import { ActionMessageSchema } from "@a2ui/web_core/v1_0";
import { expect, type Page, test } from "@playwright/test";
import { createAnswerSurface } from "../src/a2ui";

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

test("keeps a Diary-backed turn out of reloadable browser storage", async ({ page }) => {
  await mockVerification(page);
  const diary = {
    ...source,
    url: "/api/sources/diary/22222222-2222-4222-8222-222222222222/1",
    content: "A revocable Diary passage.",
  };
  const snapshot = { ...answer, evidence: [source, diary] };
  await page.route("**/api/ag-ui", (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot) }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => sessionStorage.getItem("ryan-agent-session-v1")))
    .toBe("[]");
  await page.reload();
  await expect(page.getByRole("heading", { name: /Hello World/ })).toBeVisible();
  await expect(page.getByText(answer.answer)).toHaveCount(0);
});

test("renders an A2UI response and sends its follow-up action", async ({ page }) => {
  await page.addInitScript(() => {
    (window as unknown as { cspViolations: string[] }).cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      (window as unknown as { cspViolations: string[] }).cspViolations.push(
        event.violatedDirective,
      );
    });
  });
  await mockVerification(page);
  let calls = 0;
  let lastQuestion = "";
  let lastAction: unknown;
  await page.route("**/api/ag-ui", async (route) => {
    calls++;
    const payload = route.request().postDataJSON() as {
      threadId: string;
      runId: string;
      messages: { content: string }[];
      forwardedProps?: { a2uiAction?: unknown };
    };
    lastQuestion = payload.messages.at(-1)?.content ?? "";
    lastAction = payload.forwardedProps?.a2uiAction;
    const question = "What did he build?";
    const candidate =
      calls === 1
        ? [
            { id: "root", component: "Row", children: ["card", "next"] },
            { id: "card", component: "Card", child: "answer_text" },
            { id: "answer_text", component: "Text", text: { "@path": "/answer" } },
            {
              id: "next",
              component: "Button",
              child: "next_label",
              action: { event: { name: "ask", context: { question } } },
            },
            { id: "next_label", component: "Text", text: question },
          ]
        : undefined;
    const body = {
      ...answer,
      a2ui: createAnswerSurface(answer.answer, calls === 1 ? [question] : [], "card", candidate),
    };
    await route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: [
        { type: "RUN_STARTED", threadId: payload.threadId, runId: payload.runId },
        { type: "STATE_SNAPSHOT", snapshot: body },
        { type: "RUN_FINISHED", threadId: payload.threadId, runId: payload.runId },
      ]
        .map((event) => `data: ${JSON.stringify(event)}\n\n`)
        .join(""),
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations),
  ).toEqual([]);
  if (await page.getByRole("tab", { name: "State" }).isVisible()) {
    await page.getByRole("tab", { name: "State" }).click();
    await page.getByText("Inspect interface messages").click();
    await expect(page.locator(".a2ui-inspect pre")).toContainText('"createSurface"');
  }
  await page.getByRole("button", { name: "What did he build?" }).click();
  await expect.poll(() => calls).toBe(2);
  expect(lastQuestion).toBe("What did he build?");
  expect(ActionMessageSchema.safeParse(lastAction).success).toBe(true);
  expect(lastAction).toMatchObject({
    version: "1.0",
    action: { name: "ask", surfaceId: "answer", context: { question: lastQuestion } },
  });
});

test("renders sanitized markdown without model-supplied links", async ({ page }) => {
  await mockVerification(page);
  const text = "**Supported** [external](https://example.invalid) <script>bad()</script>";
  const body = { ...answer, answer: text, a2ui: createAnswerSurface(text, []) };
  await page.route("**/api/ag-ui", (route) => route.fulfill({ json: body }));
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.locator(".a2ui-answer").getByText("Supported")).toBeVisible();
  await expect(page.locator(".a2ui-answer a")).toHaveCount(0);
  await expect(page.locator(".a2ui-answer script")).toHaveCount(0);
});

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
  await page.route("**/api/ag-ui", (route) =>
    route.fulfill({ status: 200, contentType: "text/event-stream", body: sse }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  const preview = page.locator(".citation-preview");
  await expect(preview.getByText(source.content)).toBeHidden();
  await preview.locator("summary").click();
  await expect(preview.getByText(source.content)).toBeVisible();
  await expect(preview.getByRole("link", { name: "Read full source" })).toHaveAttribute(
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

test("points Portfolio citations and evidence to the local Portfolio in development", async ({
  page,
}) => {
  await mockVerification(page);
  const portfolio = { ...source, url: "https://ryanlau1220.dev/resume" };
  await page.route("**/api/ag-ui", (route) =>
    route.fulfill({ json: { ...answer, citations: [portfolio], evidence: [portfolio] } }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  await expect(page.getByText(answer.answer)).toBeVisible();
  const localUrl = "http://127.0.0.1:3000/resume";
  const preview = page.locator(".citation-preview");
  await preview.locator("summary").click();
  await expect(preview.getByRole("link", { name: "Read full source" })).toHaveAttribute(
    "href",
    localUrl,
  );
  const expandDetails = page.getByRole("button", { name: "Expand agent details" });
  if (await expandDetails.isVisible()) await expandDetails.click();
  if (!(await page.locator(".evidence-card").isVisible()))
    await page.getByRole("button", { name: /Retrieve evidence/ }).click();
  await expect(page.locator(".evidence-card")).toHaveAttribute("href", localUrl);
  const collapseInspector = page.getByRole("button", { name: "Collapse event inspector" });
  if (await collapseInspector.isVisible()) await collapseInspector.click();
  if (await expandDetails.isVisible()) await expandDetails.click();
  await page.getByRole("tab", { name: "Artifacts" }).click();
  await expect(page.locator(".artifact")).toHaveAttribute("href", localUrl);
});

test("rechecks Diary citations before showing a preview and hides revoked sources", async ({
  page,
}) => {
  await mockVerification(page);
  const diary = {
    ...source,
    id: "diary-22222222-2222-4222-8222-222222222222-1",
    title: "Diary entry",
    url: "/api/sources/diary/22222222-2222-4222-8222-222222222222/1",
    content: "A revocable Diary passage.",
  };
  await page.route("**/api/ag-ui", (route) =>
    route.fulfill({ json: { ...answer, citations: [diary], evidence: [diary] } }),
  );
  let sourceStatus = 200;
  await page.route("**/api/sources/diary/**", (route) =>
    route.fulfill({
      status: sourceStatus,
      contentType: "text/plain",
      body: sourceStatus === 200 ? "Diary entry\n\nCurrent approved text." : "Source unavailable.",
    }),
  );
  await page.goto("/");
  await page.getByRole("button", { name: /What did Ryan do at First Pavilion/ }).click();
  const preview = page.locator(".citation-preview");
  await preview.locator("summary").click();
  await expect(preview.getByText("Current approved text.", { exact: false })).toBeVisible();
  await expect(preview.getByText(diary.content)).toHaveCount(0);
  await expect(preview.getByRole("link", { name: "Read full source" })).toHaveAttribute(
    "href",
    diary.url,
  );
  await preview.locator("summary").click();
  sourceStatus = 404;
  await preview.locator("summary").click();
  await expect(preview.getByText("This revision is no longer available.")).toBeVisible();
  await expect(preview.getByRole("link", { name: "Read full source" })).toHaveCount(0);
  await preview.locator("summary").click();
  sourceStatus = 503;
  await preview.locator("summary").click();
  await expect(preview.getByText("Could not check this source.", { exact: false })).toBeVisible();
  await expect(preview.getByRole("link", { name: "Read full source" })).toHaveCount(0);
});

test("shows errors and retries without duplicating the question", async ({ page }) => {
  await mockVerification(page);
  let calls = 0;
  await page.route("**/api/ag-ui", (route) => {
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
  await page.route("**/api/ag-ui", (route) => {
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
  await page.route("**/api/ag-ui", async (route) => {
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

test("inspector tabs support keyboard navigation and identify their panels", async ({
  page,
}, testInfo) => {
  await mockVerification(page);
  await page.goto("/");
  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Expand event inspector" }).click();
  }
  const event = page.getByRole("tab", { name: "Event", exact: true });
  await event.focus();
  await page.keyboard.press("ArrowRight");
  const request = page.getByRole("tab", { name: "Request", exact: true });
  await expect(request).toBeFocused();
  await expect(request).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Request" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Response", exact: true })).toBeFocused();
  if (testInfo.project.name === "mobile-chromium") {
    await page.getByRole("button", { name: "Collapse event inspector" }).click();
    await page.getByRole("button", { name: "Expand agent details" }).click();
  }
  const trace = page.getByRole("tab", { name: "Trace", exact: true });
  await trace.focus();
  await page.keyboard.press("End");
  await expect(page.getByRole("tab", { name: "Eval", exact: true })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Eval" })).toBeVisible();
  await page.keyboard.press("Home");
  await expect(trace).toBeFocused();
});
