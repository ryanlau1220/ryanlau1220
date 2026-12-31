import assert from "node:assert/strict";

const origin = "http://127.0.0.1:3302";
const results = [];
const ids = new Set();
for (const sample of ["diary", "portfolio"]) {
  for (const engine of ["native", "pi"]) {
    try {
      const response = await fetch(`${origin}/poc?case=${sample}&engine=${engine}`, {
        method: "POST",
        signal: AbortSignal.timeout(42_000),
      });
      assert.equal(response.status, 200);
      const events = (await response.text())
        .split("\n\n")
        .filter((event) => event.startsWith("data: "))
        .map((event) => JSON.parse(event.slice(6)));
      const failure = events.find(({ type }) => type === "RUN_ERROR");
      const last = events.at(-1);
      assert.equal(last?.type, "RUN_FINISHED", failure?.message);
      assert.equal(events[0].type, "RUN_STARTED");
      assert.equal(events[0].runId, last.runId);
      assert.ok(!ids.has(last.runId));
      ids.add(last.runId);
      const report = events.find(({ type }) => type === "STATE_SNAPSHOT")?.snapshot;
      assert.equal(report.case, sample);
      assert.equal(report.engine, engine);
      assert.equal(report.a2ui, true);
      assert.equal(report.modelCalls, engine === "native" ? 1 : 2);
      assert.equal(report.toolCalls, engine === "native" ? 0 : 1);
      assert.equal(events.filter(({ type }) => type === "TOOL_CALL_END").length, report.toolCalls);
      results.push({ ...report, transport: "validated" });
    } catch (error) {
      results.push({ case: sample, engine, transport: "failed", error: error.message });
    }
  }
}
console.log(
  JSON.stringify(
    {
      schemaVersion: 1,
      workload: "fixed public fixtures on a local Worker with live Workers AI",
      results,
    },
    null,
    2,
  ),
);

if (results.some((result) => result.transport !== "validated" || !result.factual))
  process.exitCode = 1;
