import { execFileSync, spawnSync } from "node:child_process";

const [previous = "", head = "HEAD"] = process.argv.slice(2);
const allWorkers = ["diary", "portfolio", "agent"];

function changedFiles() {
  if (!previous || spawnSync("git", ["cat-file", "-e", `${previous}^{commit}`]).status !== 0) {
    return null;
  }
  return execFileSync("git", ["diff", "--name-only", previous, head], { encoding: "utf8" })
    .trim()
    .split("\n")
    .filter(Boolean);
}

const files = changedFiles();
const workers = new Set();
const includeAllWorkers = () => {
  for (const worker of allWorkers) workers.add(worker);
};
if (files === null) {
  includeAllWorkers();
} else {
  for (const file of files) {
    if (
      file === "apps/docs/scripts/openapi.mjs" ||
      file === "apps/docs/package.json" ||
      file === "apps/packages/api/package.json" ||
      file === "apps/pnpm-lock.yaml"
    ) {
      includeAllWorkers();
    } else if (file.startsWith("apps/packages/api/")) {
      if (file === "apps/packages/api/agent.ts" || file === "apps/packages/api/agent-protocol.ts") {
        workers.add("agent");
      } else if (
        file === "apps/packages/api/diary.ts" ||
        file === "apps/packages/api/diary-domain.ts"
      ) {
        workers.add("diary");
      } else if (file === "apps/packages/api/portfolio.ts") {
        workers.add("portfolio");
      } else if (file !== "apps/packages/api/docs.ts") {
        includeAllWorkers();
      }
    } else if (file.startsWith("apps/packages/knowledge/")) {
      workers.add("diary");
      workers.add("agent");
    }
  }
}

console.log(allWorkers.filter((worker) => workers.has(worker)).join(" "));
