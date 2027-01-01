import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../../apps/tools/migrate-db.mjs", import.meta.url));

test("D1 migration resolves the configured ID and requires an explicit target", async () => {
  const dir = await mkdtemp(join(tmpdir(), "migrate-db-"));
  const capture = join(dir, "args");
  try {
    await writeFile(join(dir, "cloudflare.config.ts"), 'export default { worker: { env: { DB: { type: "d1", id: "fixture-id" } } } };\n');
    await writeFile(join(dir, "pnpm"), '#!/bin/sh\nprintf "%s\\n" "$@" > "$D1_TEST_CAPTURE"\n');
    await chmod(join(dir, "pnpm"), 0o755);
    const env = { ...process.env, PATH: `${dir}${delimiter}${process.env.PATH}`, D1_TEST_CAPTURE: capture };
    execFileSync(process.execPath, [script, "DB", "--local"], { cwd: dir, env });
    assert.deepEqual((await readFile(capture, "utf8")).trim().split("\n"), [
      "exec", "cf", "d1", "migrations", "apply", "fixture-id", "--dir", "migrations",
      "--local", "--persist-to", ".wrangler/state",
    ]);
    execFileSync(process.execPath, [script, "DB", "--remote"], { cwd: dir, env });
    assert.deepEqual((await readFile(capture, "utf8")).trim().split("\n"), [
      "exec", "cf", "d1", "migrations", "apply", "fixture-id", "--dir", "migrations",
    ]);
    assert.notEqual(spawnSync(process.execPath, [script, "DB"], { cwd: dir, env }).status, 0);
    assert.notEqual(spawnSync(process.execPath, [script, "MISSING", "--remote"], { cwd: dir, env }).status, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
