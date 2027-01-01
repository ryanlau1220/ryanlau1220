import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));

test("per-app release history includes an earlier merge-only lockfile change", async () => {
  const fixture = await mkdtemp(join(tmpdir(), "deployment-plan-"));
  const git = (...args) => execFileSync("git", args, { cwd: fixture, encoding: "utf8" }).trim();
  try {
    const createFile = async (path, content) => {
      const target = join(fixture, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    };
    await createFile(".github/scripts/deployment-plan.mjs", "");
    await copyFile(
      join(root, ".github/scripts/deployment-plan.mjs"),
      join(fixture, ".github/scripts/deployment-plan.mjs"),
    );
    await createFile("apps/package.json", JSON.stringify({
      name: "release-plan-fixture",
      private: true,
      packageManager: "pnpm@10.32.1",
    }));
    await createFile("apps/turbo.json", "{\"tasks\":{}}");
    const apps = { diary: "diary-app", docs: "docs-app", portfolio: "portfolio-app", agent: "personal-agent" };
    await createFile("apps/pnpm-workspace.yaml", `packages: ${JSON.stringify(Object.keys(apps))}\n`);
    for (const [directory, name] of Object.entries(apps))
      await createFile(`apps/${directory}/package.json`, JSON.stringify({
        name,
        ...(directory === "diary" && { dependencies: { zod: "^4.6.0" } }),
      }));
    const lock = (version) => `lockfileVersion: '9.0'
importers:
  .: {}
  agent: {}
  portfolio: {}
  docs: {}
  diary:
    dependencies:
      zod:
        specifier: ^4.6.0
        version: ${version}
packages:
  zod@${version}:
    resolution: {}
snapshots:
  zod@${version}: {}
`;
    await createFile("apps/pnpm-lock.yaml", lock("4.6.6"));
    git("init", "-b", "main", "-q");
    git("config", "user.email", "fixture@example.invalid");
    git("config", "user.name", "Deployment test");
    git("config", "commit.gpgsign", "false");
    git("add", ".");
    git("commit", "-qm", "first deployment");
    const deployed = git("rev-parse", "HEAD");

    // Turbo resolves the real workspace graph from this small fixture without an install.
    await symlink(join(root, "apps/node_modules"), join(fixture, "apps/node_modules"));
    await createFile("apps/pnpm-lock.yaml", lock("4.6.7"));
    git("add", "apps/pnpm-lock.yaml");
    git("commit", "-qm", "dependency merge without a release");
    const dependencyMerge = git("rev-parse", "HEAD");

    await writeFile(join(fixture, "apps/docs/release-notes.md"), "Owner documentation update\n");
    git("add", "apps/docs/release-notes.md");
    git("commit", "-qm", "owner documentation change");
    const owner = git("rev-parse", "HEAD");
    const plan = (app, previous = deployed, force = false) =>
      execFileSync(process.execPath, [
        "../.github/scripts/deployment-plan.mjs", app, previous, owner, String(force),
      ], { cwd: join(fixture, "apps"), encoding: "utf8" });

    assert.match(plan("diary"), /^deploy=true\b/);
    assert.match(plan("docs"), /^deploy=true\b/);
    assert.match(plan("agent"), /^deploy=false\b/);
    assert.match(plan("portfolio"), /^deploy=false\b/);
    assert.match(plan("diary", dependencyMerge), /^deploy=false\b/);
    assert.match(plan("docs", owner), /^deploy=false\b/);
    assert.match(plan("docs", owner, true), /^deploy=true\b/);

    await createFile("apps/tools/migrate-db.mjs", "// migration tool\n");
    git("add", "apps/tools/migrate-db.mjs");
    git("commit", "-qm", "update database migration tool");
    const toolChange = git("rev-parse", "HEAD");
    for (const app of Object.keys(apps)) {
      const result = execFileSync(process.execPath, [
        "../.github/scripts/deployment-plan.mjs", app, owner, toolChange,
      ], { cwd: join(fixture, "apps"), encoding: "utf8" });
      assert.match(result, new RegExp(`^deploy=${app === "diary" || app === "portfolio"}\\b`));
    }
  } finally {
    await rm(fixture, { recursive: true, force: true });
  }
});
