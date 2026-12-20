import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { sanitizeRetrievalRun } from "../../apps/packages/benchmarks/index.ts";

const run = {
  id: `${process.env.GITHUB_RUN_ID}.${process.env.GITHUB_RUN_ATTEMPT}`,
  commit: process.env.GITHUB_SHA,
  timestamp: new Date().toISOString(),
  environment: `github-actions/${process.env.RUNNER_OS}/${process.version}`,
};
let report;
try {
  execFileSync("pnpm", ["--filter", "personal-agent", "ingest"], { stdio: "inherit" });
  const raw = JSON.parse(execFileSync(process.execPath, ["agent/evals/retrieval.mjs", "--offline"], { encoding: "utf8" }));
  report = sanitizeRetrievalRun({ ...raw, run, status: "passed" });
} catch {
  report = sanitizeRetrievalRun({ schemaVersion: 1, benchmark: "agent-keyword-retrieval", run, status: "failed" });
  console.error("Agent keyword evaluation failed. The run metadata has been preserved.");
  process.exitCode = 1;
}
await mkdir("benchmark-results", { recursive: true });
await writeFile("benchmark-results/agent-keyword.json", JSON.stringify(report, null, 2) + "\n");
