import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const [bindingName, target] = process.argv.slice(2);
if (!bindingName || !["--local", "--remote"].includes(target)) {
  throw new Error("Usage: node ../tools/migrate-db.mjs <binding> <--local|--remote>");
}
const { default: config } = await import(pathToFileURL(resolve("cloudflare.config.ts")));
const binding = config.worker.env[bindingName];
if (binding?.type !== "d1" || !binding.id) throw new Error(`No D1 ID for ${bindingName}`);
const args = ["exec", "cf", "d1", "migrations", "apply", binding.id, "--dir", "migrations"];
if (target === "--local") args.push("--local", "--persist-to", ".wrangler/state");
execFileSync("pnpm", args, { stdio: "inherit" });
