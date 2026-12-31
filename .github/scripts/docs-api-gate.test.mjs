import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./docs-api-gate.mjs", import.meta.url));

test("Docs waits only for Workers whose OpenAPI inputs changed", () => {
  const directory = mkdtempSync(join(tmpdir(), "docs-api-gate-"));
  const git = (...args) => execFileSync("git", args, { cwd: directory, encoding: "utf8" }).trim();
  const write = (path, content) => {
    const target = join(directory, path);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, content);
  };
  const commit = (path, content) => {
    write(path, content);
    git("add", path);
    git("commit", "-qm", path);
    return git("rev-parse", "HEAD");
  };
  const gate = (previous) =>
    execFileSync(process.execPath, [script, previous, "HEAD"], {
      cwd: directory,
      encoding: "utf8",
    }).trim();
  try {
    git("init", "-b", "main", "-q");
    git("config", "user.email", "fixture@example.invalid");
    git("config", "user.name", "Docs gate test");
    git("config", "commit.gpgsign", "false");

    const released = commit("apps/docs/src/content/docs/index.md", "Before\n");
    assert.equal(gate(released), "");
    assert.equal(gate(""), "diary portfolio agent");

    const prose = commit("apps/docs/src/content/docs/index.md", "After\n");
    assert.equal(gate(released), "");

    const docsContract = commit("apps/packages/api/docs.ts", "Docs endpoint\n");
    assert.equal(gate(prose), "");

    const agentContract = commit("apps/packages/api/agent.ts", "Agent endpoint\n");
    assert.equal(gate(docsContract), "agent");

    const diaryContract = commit("apps/packages/api/diary.ts", "Diary endpoint\n");
    assert.equal(gate(agentContract), "diary");
    assert.equal(gate(docsContract), "diary agent");

    const portfolioContract = commit("apps/packages/api/portfolio.ts", "Portfolio endpoint\n");
    assert.equal(gate(diaryContract), "portfolio");

    const generator = commit("apps/docs/scripts/openapi.mjs", "Generator\n");
    assert.equal(gate(portfolioContract), "diary portfolio agent");
    assert.equal(gate(generator), "");

    const sharedError = commit("apps/packages/api/http-errors.ts", "Shared error schema\n");
    assert.equal(gate(generator), "diary portfolio agent");
    commit("apps/packages/knowledge/index.ts", "Publication schema\n");
    assert.equal(gate(sharedError), "diary agent");
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
