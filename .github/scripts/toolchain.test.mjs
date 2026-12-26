import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

test("CI and workspace use the same pnpm and Node pins", () => {
  const pnpm = JSON.parse(read("apps/package.json")).packageManager.split("@")[1];
  const node = Number(read("apps/.node-version").trim().split(".")[0]);
  const files = globSync([".github/workflows/*.yml", ".github/actions/*/action.yml"], { cwd: root });
  for (const path of files) {
    for (const [, action, inputs] of read(path).matchAll(
      /uses: (pnpm\/action-setup|actions\/setup-node)@[^\n]+\n([\s\S]*?)(?=\n\s*- |$)/g,
    )) {
      if (action === "pnpm/action-setup") {
        assert.equal(inputs.match(/^\s+version:\s*["']?([^"'\s]+)["']?\s*$/m)?.[1], pnpm, path);
      } else {
        assert.equal(
          inputs.match(/^\s+node-version-file:\s*["']?([^"'\s]+)["']?\s*$/m)?.[1],
          "apps/.node-version",
          path,
        );
      }
    }
  }
  for (const path of globSync("apps/*/package.json", { cwd: root })) {
    const types = JSON.parse(read(path)).devDependencies?.["@types/node"];
    if (types) assert.equal(Number(types.match(/\d+/)?.[0]), node, path);
  }
});

test("the workspace release-age floor matches Dependabot's default cooldown", () => {
  const npm = read(".github/dependabot.yml").split(/  - package-ecosystem: /)[1];
  assert.match(npm, /^npm\s/);
  const days = Number(npm.match(/^\s+default-days:\s*(\d+)$/m)?.[1]);
  const minutes = Number(read("apps/pnpm-workspace.yaml").match(/^minimumReleaseAge:\s*(\d+)$/m)?.[1]);
  assert.ok(days > 0, "Dependabot cooldown is required");
  assert.equal(minutes, days * 24 * 60);
});
