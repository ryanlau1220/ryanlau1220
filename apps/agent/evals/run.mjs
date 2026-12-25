import cases from "./cases.json" with { type: "json" };
import { evaluate } from "./evaluate.mjs";

const usage = "Usage: node evals/run.mjs --url http://localhost:3002 [--case CASE_ID]";
const args = process.argv.slice(2);
if (args.includes("--help")) {
  console.log(usage);
  process.exit(0);
}
if (
  args.some((arg, index) => index % 2 === 0 && !["--url", "--case"].includes(arg)) ||
  args.length % 2 !== 0
) {
  console.error(usage);
  process.exit(2);
}
const option = (name) => {
  const index = args.indexOf(name);
  return index < 0 ? undefined : args[index + 1];
};
const endpoint = option("--url");
if (!endpoint) {
  console.error(usage);
  process.exit(2);
}
let url;
try {
  url = new URL("/api/chat", endpoint);
} catch {
  console.error("Invalid endpoint URL");
  process.exit(2);
}
if (
  !["http:", "https:"].includes(url.protocol) ||
  !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
) {
  console.error("Expected a local HTTP(S) endpoint");
  process.exit(2);
}
// Cloudflare's Turnstile test keys accept this token, so evaluate a local Worker that uses them
// (see .env.example). A Worker with a real secret key rejects it.
const TEST_TOKEN = "XXXX.DUMMY.TOKEN.XXXX";
const selected = option("--case") ? cases.filter((item) => item.id === option("--case")) : cases;
if (!selected.length) {
  console.error("Unknown case ID");
  process.exit(2);
}
console.log(
  "Evaluation uses live model requests. Citation checks do not verify factual support; review each answer manually.\n",
);
let failures = 0;
for (const item of selected) {
  try {
    let response;
    for (let attempt = 0; ; attempt++) {
      response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", origin: url.origin },
        body: JSON.stringify({ messages: item.messages, turnstileToken: TEST_TOKEN }),
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      });
      if (response.status !== 429 || attempt === 3) break;
      const wait = Math.min(Number(response.headers.get("retry-after")) || 60, 60);
      console.error(`Rate limited; retrying ${item.id} in ${wait} s.`);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
    }
    const body = await response.json();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${body.error ?? "request failed"}`);
    const result = evaluate(item, body);
    const failed = Object.entries(result.checks)
      .filter(([, passed]) => !passed)
      .map(([name]) => name);
    if (failed.length) failures++;
    console.log(
      JSON.stringify({
        id: item.id,
        category: item.category,
        checks: result.checks,
        answer: body.answer,
        citations: body.citations,
        elapsedMs:
          Number.isFinite(body.elapsedMs) && body.elapsedMs >= 0 ? body.elapsedMs : undefined,
        manualReview: result.manualReview,
      }),
    );
  } catch (error) {
    failures++;
    console.log(
      JSON.stringify({
        id: item.id,
        error: error instanceof Error ? error.message : String(error),
        manualReview: item.review,
      }),
    );
  }
}
console.log(
  `\n${selected.length - failures}/${selected.length} cases passed applicable mechanical checks. All cases still require manual review.`,
);
if (failures) process.exitCode = 1;
