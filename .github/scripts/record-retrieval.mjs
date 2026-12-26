import { execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { RETRIEVAL_BENCHMARK, sanitizeRetrievalRun } from "../../apps/packages/benchmarks/index.ts";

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
  const floor = JSON.parse(await readFile("agent/evals/retrieval-floor.json", "utf8"));
  if (
    report.datasetSha256 !== floor.datasetSha256 ||
    report.recallHits[5] < floor.minimumTopFiveHits ||
    report.unanswerableWithEvidence > floor.maximumUnanswerableWithEvidence
  ) {
    report.status = "regressed";
    console.error("Agent keyword evaluation missed its versioned dataset or acceptance floor.");
    process.exitCode = 1;
  }
} catch {
  report = sanitizeRetrievalRun({
    schemaVersion: 1,
    benchmark: RETRIEVAL_BENCHMARK,
    run,
    status: "failed",
  });
  console.error("Agent keyword evaluation failed. The run metadata has been preserved.");
  process.exitCode = 1;
}
await mkdir("tools/results", { recursive: true });
await writeFile("tools/results/agent-keyword.json", JSON.stringify(report, null, 2) + "\n");
if (process.env.GITHUB_OUTPUT) {
  await appendFile(process.env.GITHUB_OUTPUT, `attempt=${process.env.GITHUB_RUN_ATTEMPT}\n`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    "## Agent keyword retrieval",
    "",
    `- Run: \`${report.run.id}\``,
    `- Commit: \`${report.run.commit}\``,
    `- Result: **${report.status}**`,
  ];
  if (report.status !== "failed") {
    lines.push(
      `- Recall@5: ${report.recallHits[5]}/${report.answerable}`,
      `- Unanswerable cases with retrieved evidence: ${report.unanswerableWithEvidence}/${report.unanswerable}`,
      `- Dataset: \`${report.datasetSha256}\``,
    );
  }
  await appendFile(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);
}
