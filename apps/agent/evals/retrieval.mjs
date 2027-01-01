// Scores retrieval against labelled questions with the production retrieval code, real
// Workers AI embeddings and the Vectorize index (read-only). Uses your Wrangler login.
//
//   pnpm eval:retrieval
//   pnpm eval:retrieval --offline
//   pnpm eval:retrieval --offline --holdout
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runnerImport } from "vite";
import { getPlatformProxy } from "wrangler";
import cloudflare from "../cloudflare.config.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const load = async (path) =>
  (await runnerImport(join(root, path), { configFile: false, root, logLevel: "error" })).module;
const { retrieveEvidence } = await load("src/knowledge/retrieval.ts");
const datasetFile = process.argv.includes("--holdout")
  ? "retrieval-holdout.json"
  : "retrieval-cases.json";
const dataset = await readFile(join(root, "evals", datasetFile), "utf8");
const cases = JSON.parse(dataset);
const offline = process.argv.includes("--offline");
const answerable = cases.filter((item) => item.relevantSourceIds.length);
const unanswerable = cases.filter((item) => !item.relevantSourceIds.length);

let directory;
let platform;
if (!offline) {
  directory = await mkdtemp(join(tmpdir(), "agent-retrieval-"));
  const configPath = join(directory, "wrangler.json");
  await writeFile(
    configPath,
    JSON.stringify({
      name: "agent-retrieval-eval",
      compatibility_date: cloudflare.worker.compatibilityDate,
      ai: { binding: "AI", remote: true },
      vectorize: [
        {
          binding: "VECTOR_INDEX",
          index_name: cloudflare.worker.env.VECTOR_INDEX.name,
          remote: true,
        },
      ],
    }),
  );
  platform = await getPlatformProxy({ configPath, persist: false, remoteBindings: true });
}

const env = platform?.env;
// Each question is embedded once and reused across search paths and thresholds.
const cache = new Map();
const AI = {
  run(model, input) {
    if (input.text.length !== 1) return env.AI.run(model, input);
    const key = `${model}\n${input.text[0]}`;
    if (!cache.has(key)) cache.set(key, env.AI.run(model, input));
    return cache.get(key);
  },
};

const hit = (ids, item, k) => ids.slice(0, k).some((id) => item.relevantSourceIds.includes(id));
async function score(label, environment) {
  const results = [];
  for (const item of cases)
    results.push(await retrieveEvidence(item.question, item.previousQuestion ?? "", environment));
  const ids = results.map((result) => result.evidence.map((doc) => doc.id));
  const recall = (k) => answerable.filter((item) => hit(ids[cases.indexOf(item)], item, k)).length;
  const reachModel = unanswerable.filter((item) => ids[cases.indexOf(item)].length).length;
  if (offline) {
    console.log(
      JSON.stringify(
        {
          schemaVersion: 1,
          benchmark: "agent-keyword-retrieval",
          datasetSha256: createHash("sha256").update(dataset).digest("hex"),
          cases: cases.length,
          answerable: answerable.length,
          recallHits: { 1: recall(1), 3: recall(3), 5: recall(5) },
          unanswerableWithEvidence: reachModel,
          unanswerable: unanswerable.length,
        },
        null,
        2,
      ),
    );
    return;
  }
  const paths = {};
  for (const result of results) {
    const path = [result.index ?? "keyword", result.note].filter(Boolean).join(", ");
    paths[path] = (paths[path] ?? 0) + 1;
  }
  console.log(
    `${label.padEnd(30)} R@1 ${String(recall(1)).padStart(2)}  R@3 ${String(recall(3)).padStart(2)}  R@5 ${String(recall(5)).padStart(2)} of ${answerable.length}   unanswerable reaching the model ${reachModel}/${unanswerable.length}   paths ${JSON.stringify(paths)}`,
  );
  return ids;
}

async function scoreRemote() {
  const chunking = await load("src/knowledge/chunks.ts");
  const documents = JSON.parse(await readFile(join(root, "src/documents.generated.json"), "utf8"));
  console.log(
    `${cases.length} questions, ${answerable.length} answerable. Model ${chunking.EMBEDDING_MODEL}.\n`,
  );
  await score("keyword only", {});
  for (const threshold of ["0.3", "0.35", "0.4", "0.45", "0.5"])
    await score(`in-Worker vectors, t=${threshold}`, { AI, VECTOR_SCORE_THRESHOLD: threshold });
  const memory = await score("in-Worker vectors, default", { AI });
  const vectorize = await score("Vectorize, default", { AI, VECTOR_INDEX: env.VECTOR_INDEX });
  const same = memory.filter((ids, i) => ids.join() === vectorize[i].join()).length;
  console.log(
    `\nVectorize and in-Worker vectors returned identical evidence for ${same}/${cases.length} questions.`,
  );

  // Raw similarity, to choose the threshold: the best relevant score per answerable question
  // and the top score for each question the sources cannot answer.
  const chunks = chunking.chunkSources(documents);
  const vectors = (await env.AI.run(chunking.EMBEDDING_MODEL, { text: chunks.map((c) => c.text) }))
    .data;
  const best = async (item, relevant) => {
    const followup = /\b(it|its|they|them|that|those|he|his|there)\b/i.test(item.question);
    const text =
      followup && item.previousQuestion
        ? `${item.previousQuestion}\n${item.question}`
        : item.question;
    const [query] = (await AI.run(chunking.EMBEDDING_MODEL, { text: [text] })).data;
    return Math.max(
      ...chunks
        .map((chunk, i) => ({ chunk, value: chunking.cosine(query, vectors[i]) }))
        .filter(({ chunk }) => !relevant || relevant.includes(chunk.sourceId))
        .map(({ value }) => value),
    );
  };
  const relevant = (
    await Promise.all(answerable.map((item) => best(item, item.relevantSourceIds)))
  ).sort();
  const other = (await Promise.all(unanswerable.map((item) => best(item)))).sort();
  const at = (values, p) => values[Math.floor((values.length - 1) * p)].toFixed(3);
  console.log(
    `Best relevant score: min ${at(relevant, 0)}, 10th percentile ${at(relevant, 0.1)}, median ${at(relevant, 0.5)}.`,
  );
  console.log(
    `Top score for unanswerable questions: median ${at(other, 0.5)}, max ${at(other, 1)}.`,
  );
}

try {
  if (offline) await score("keyword only", {});
  else await scoreRemote();
} finally {
  await platform?.dispose();
  if (directory) await rm(directory, { recursive: true, force: true });
}
