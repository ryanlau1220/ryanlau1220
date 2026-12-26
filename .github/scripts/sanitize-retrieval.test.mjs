import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

test("benchmark publication accepts only the matching commit, run, and producer attempt", (t) => {
  const directory = mkdtempSync(join(tmpdir(), "benchmark-provenance-"));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const script = fileURLToPath(new URL("./sanitize-retrieval.mjs", import.meta.url));
  const source = join(directory, "source.json");
  const target = join(directory, "public.json");
  const env = {
    ...process.env,
    GITHUB_SHA: "a".repeat(40),
    GITHUB_RUN_ID: "123",
    // A retried publisher can receive an artifact from an earlier attempt of the producer.
    GITHUB_RUN_ATTEMPT: "3",
    RETRIEVAL_ATTEMPT: "2",
  };
  const record = {
    schemaVersion: 1,
    benchmark: "agent-keyword-retrieval",
    status: "failed",
    run: {
      id: "",
      commit: "",
      timestamp: "2026-12-20T12:40:00.000Z",
      environment: "github-actions/Linux/v24.14.0",
    },
  };

  for (const commit of [env.GITHUB_SHA, "b".repeat(40)]) {
    for (const run of [env.GITHUB_RUN_ID, "124"]) {
      for (const attempt of ["1", env.RETRIEVAL_ATTEMPT, env.GITHUB_RUN_ATTEMPT]) {
        const input = { ...record, run: { ...record.run, id: `${run}.${attempt}`, commit } };
        const description = `commit ${commit[0]}, run ${run}, attempt ${attempt}`;
        writeFileSync(source, JSON.stringify(input));
        const result = spawnSync(process.execPath, [script, source, target], {
          env,
          encoding: "utf8",
        });
        assert.ifError(result.error);
        if (commit === env.GITHUB_SHA && run === env.GITHUB_RUN_ID && attempt === env.RETRIEVAL_ATTEMPT) {
          assert.equal(result.status, 0, result.stderr);
          assert.deepEqual(JSON.parse(readFileSync(target, "utf8")), input, description);
          rmSync(target);
        } else {
          assert.equal(result.status, 1, description);
          assert.match(result.stderr, /Benchmark (commit|record) does not match/);
          assert.equal(existsSync(target), false, description);
        }
      }
    }
  }
});
