import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";

test("judge calibration refuses to choose a provider implicitly", () => {
  const run = spawnSync(
    process.execPath,
    ["--input-type=module", "-e", 'import "./evals/judge.config.mjs"'],
    {
      cwd: new URL("..", import.meta.url),
      env: { ...process.env, AGENT_JUDGE_PROVIDER: "" },
      encoding: "utf8",
    },
  );
  assert.notEqual(run.status, 0);
  assert.match(run.stderr, /Set AGENT_JUDGE_PROVIDER explicitly/);
});

test("judge calibration uses synthetic evidence and an explicitly selected provider", async () => {
  process.env.AGENT_JUDGE_PROVIDER = "file://fixture-provider.mjs";
  const { default: config } = await import("./judge.config.mjs");
  assert.equal(config.sharing, false);
  assert.deepEqual(config.providers, ["echo"]);
  assert.equal(config.tests.length, 6);
  assert.ok(
    config.tests.some(({ assert: assertions }) => assertions[0].type === "context-faithfulness"),
  );
  assert.ok(
    config.tests.some(
      ({ assert: assertions }) => assertions[0].type === "not-context-faithfulness",
    ),
  );
  assert.ok(
    config.tests.every(
      ({ assert: assertions }) => assertions[0].provider === process.env.AGENT_JUDGE_PROVIDER,
    ),
  );
});
