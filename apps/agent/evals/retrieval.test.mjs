import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("offline retrieval meets the independent holdout floor", () => {
  const script = fileURLToPath(new URL("./retrieval.mjs", import.meta.url));
  const report = JSON.parse(
    execFileSync(process.execPath, [script, "--offline", "--holdout"], {
      encoding: "utf8",
      timeout: 20_000,
    }),
  );
  assert.equal(
    report.datasetSha256,
    "9acdc0c3d470a61b7d3c5b20784aa4208958dc23bb2ac1f692a281113234023d",
  );
  assert.ok(report.recallHits[5] >= 18, `Holdout Recall@5 fell to ${report.recallHits[5]}`);
  assert.ok(
    report.unanswerableWithEvidence <= 2,
    `Holdout unanswerable cases with evidence rose to ${report.unanswerableWithEvidence}`,
  );
});
