import { readFile, writeFile } from "node:fs/promises";
import { retrievalRunKey, sanitizeRetrievalRun } from "../../apps/packages/benchmarks/index.ts";

const [source, target] = process.argv.slice(2);
const run = sanitizeRetrievalRun(JSON.parse(await readFile(source, "utf8")));
if (run.run.commit !== process.env.GITHUB_SHA) throw new Error("Benchmark commit does not match the workflow");
if (run.run.id.split(".")[0] !== process.env.GITHUB_RUN_ID) {
  throw new Error("Benchmark run does not match the workflow");
}
await writeFile(target, JSON.stringify(run, null, 2) + "\n");
console.log(retrievalRunKey(run));
