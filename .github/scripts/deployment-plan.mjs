import { execFileSync, spawnSync } from "node:child_process";

const packages = { agent: "personal-agent", diary: "diary-app", docs: "docs-app", portfolio: "portfolio-app" };
const [app, previous = "", head = "HEAD", force] = process.argv.slice(2);
if (!Object.hasOwn(packages, app)) throw new Error("Unknown deployment app");

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function hasCommit(ref) {
  return spawnSync("git", ["cat-file", "-e", `${ref}^{commit}`]).status === 0;
}

function ancestor(base, target) {
  const status = spawnSync("git", ["merge-base", "--is-ancestor", base, target]).status;
  if (status !== 0 && status !== 1) throw new Error("Unable to compare deployment commits");
  return status === 0;
}

function decide() {
  if (!previous || !hasCommit(previous)) return [true, "No usable successful deployment marker"];
  if (previous !== head && ancestor(head, previous)) return [false, "A newer commit is deployed"];
  if (!ancestor(previous, head)) throw new Error("Deployment history diverged from main");
  if (force === "true") return [true, "Manual redeploy"];
  const files = git(["diff", "--name-only", previous, head]).split("\n").filter(Boolean);
  const external = [
    ".github/workflows/pipeline.yml",
    ".github/workflows/deploy-apps.yml",
    ".github/actions/deploy-worker/action.yml",
    ".github/scripts/deployment-plan.mjs",
    "apps/.node-version",
  ];
  if (files.some((file) => external.includes(file))) return [true, "Deployment tooling changed"];
  if (["diary", "portfolio"].includes(app) && files.includes("apps/tools/migrate-db.mjs")) {
    return [true, "Database migration tooling changed"];
  }

  if (app === "agent" && files.some((file) => [
    "apps/WORKSPACE.md",
    "apps/SETUP.md",
    "apps/diary/SETUP.md",
    "apps/portfolio/SETUP.md",
    "apps/portfolio/public/Ryan Lau_Resume.pdf",
  ].includes(file))) return [true, "An approved source changed"];

  if (app !== "docs" && files.every((file) => file.endsWith(".md") || file.endsWith(".mdx"))) {
    return [false, "No app build input changed"];
  }

  const output = JSON.parse(execFileSync("pnpm", [
    "exec", "turbo", "query", "affected", "--packages", packages[app], "--base", previous, "--head", head,
  ], { encoding: "utf8" }));
  const affected = output.data?.affectedPackages?.items;
  if (!Array.isArray(affected)) throw new Error("Turbo did not return affected packages");
  const match = affected.find(({ name }) => name === packages[app]);
  return match
    ? [true, `Workspace app affected (${match.reason.__typename})`]
    : [false, "App and dependency graph are unchanged"];
}

const [deploy, reason] = decide();
console.log(`deploy=${deploy}\nreason=${reason}`);
