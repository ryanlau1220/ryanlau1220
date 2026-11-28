// Rebuilds the Vectorize index from the approved sources, so it matches what the Worker deploys.
// It uses your Wrangler login (or CLOUDFLARE_API_TOKEN in CI) and never prints credentials.
//
//   pnpm index              embed and upsert changed sources, delete stale vectors, then verify
//   pnpm index --dry-run    show what would change without writing
//   pnpm index --force      rewrite every vector even if the index is up to date
//   pnpm index --index NAME use another index, for example a temporary test index
//
// Vectorize applies writes asynchronously and can serve old and new data for a few minutes.
// The Worker checks every match against the deployed corpus and searches its own in-memory
// vectors until the index has caught up, so answers stay correct during that window.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runnerImport } from "vite";
import { getPlatformProxy, unstable_readConfig } from "wrangler";

const root = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const option = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
const config = unstable_readConfig({ config: join(root, "wrangler.jsonc") });
const indexName =
  option("--index") ??
  config.vectorize.find((binding) => binding.binding === "VECTOR_INDEX")?.index_name;
if (!indexName) throw new Error("No VECTOR_INDEX binding in wrangler.jsonc; pass --index NAME.");

const { module: chunking } = await runnerImport(join(root, "src/knowledge/chunks.ts"), {
  configFile: false,
  root,
  logLevel: "error",
});
const documents = JSON.parse(await readFile(join(root, "src/documents.generated.json"), "utf8"));
const chunks = chunking.chunkSources(documents);
const corpus = await chunking.corpusVersion(chunks);
const current = new Set(chunks.map((chunk) => chunk.id));

const run = promisify(execFile);
async function listIds() {
  const ids = [];
  let cursor;
  do {
    const { stdout } = await run(
      process.execPath,
      [
        join(root, "node_modules/wrangler/bin/wrangler.js"),
        "vectorize",
        "list-vectors",
        indexName,
        "--json",
        "--count",
        "1000",
        ...(cursor ? ["--cursor", cursor] : []),
      ],
      { cwd: root, maxBuffer: 16 * 1024 * 1024 },
    );
    const page = JSON.parse(stdout.slice(stdout.indexOf("{")));
    ids.push(...page.vectors.map((vector) => vector.id));
    cursor = page.isTruncated ? page.nextCursor : undefined;
  } while (cursor);
  return ids;
}

// Only the bindings this script needs, so the app's other settings cannot affect it.
const directory = await mkdtemp(join(tmpdir(), "agent-index-"));
const configPath = join(directory, "wrangler.json");
await writeFile(
  configPath,
  JSON.stringify({
    name: "agent-index-sync",
    compatibility_date: config.compatibility_date,
    ai: { binding: "AI", remote: true },
    vectorize: [{ binding: "INDEX", index_name: indexName, remote: true }],
  }),
);
const { env, dispose } = await getPlatformProxy({
  configPath,
  persist: false,
  remoteBindings: true,
});

async function storedCorpus(ids) {
  const found = new Map();
  for (let offset = 0; offset < ids.length; offset += 20)
    for (const vector of await env.INDEX.getByIds(ids.slice(offset, offset + 20)))
      found.set(vector.id, vector.metadata?.corpus);
  return found;
}
async function inSync() {
  const stored = await storedCorpus([...current]);
  const [{ matches }, info] = await Promise.all([
    env.INDEX.query(probe, { topK: 1, returnMetadata: "all" }),
    env.INDEX.describe(),
  ]);
  return (
    [...current].every((id) => stored.get(id) === corpus) &&
    info.vectorCount === current.size &&
    matches[0]?.id === chunks[0].id &&
    matches[0]?.metadata?.corpus === corpus
  );
}

let probe;
try {
  const stale = (await listIds()).filter((id) => !current.has(id));
  const stored = await storedCorpus([...current]);
  const changed = chunks.filter((chunk) => stored.get(chunk.id) !== corpus);
  console.log(
    `${indexName}: ${chunks.length} chunks from ${documents.length} sources, corpus ${corpus}, model ${chunking.EMBEDDING_MODEL}`,
  );
  const writes = args.includes("--force") ? chunks : changed;
  console.log(`Upsert ${writes.length} vectors; delete ${stale.length} stale vectors.`);
  if (args.includes("--dry-run") || (!writes.length && !stale.length)) {
    if (!writes.length && !stale.length) console.log("Index is up to date.");
  } else {
    // Every vector carries the corpus version, so a changed corpus rewrites them all.
    const vectors = [];
    for (let offset = 0; offset < writes.length; offset += 50) {
      const batch = writes.slice(offset, offset + 50);
      const response = await env.AI.run(chunking.EMBEDDING_MODEL, {
        text: batch.map((chunk) => chunk.text),
      });
      if (!Array.isArray(response?.data) || response.data.length !== batch.length)
        throw new Error("Invalid embedding response");
      batch.forEach((chunk, index) => {
        const values = response.data[index];
        if (!chunking.isEmbedding(values)) throw new Error("Invalid embedding dimensions");
        vectors.push({
          id: chunk.id,
          values,
          metadata: { sourceId: chunk.sourceId, chunkIndex: chunk.chunkIndex, corpus },
        });
      });
    }
    probe = vectors.find((vector) => vector.id === chunks[0].id)?.values;
    for (let offset = 0; offset < vectors.length; offset += 1000)
      await env.INDEX.upsert(vectors.slice(offset, offset + 1000));
    for (let offset = 0; offset < stale.length; offset += 1000)
      await env.INDEX.deleteByIds(stale.slice(offset, offset + 1000));
    console.log("Written. Waiting for Vectorize to serve the new corpus consistently…");
  }
  probe ??= Array.from((await env.INDEX.getByIds([chunks[0].id]))[0]?.values ?? []);
  if (probe.length && !args.includes("--dry-run")) {
    // Replicas catch up at different times, so require several consistent reads in a row.
    const deadline = Date.now() + 5 * 60_000;
    let streak = 0;
    while (streak < 3 && Date.now() < deadline) {
      streak = (await inSync()) ? streak + 1 : 0;
      if (streak < 3) await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    console.log(
      streak >= 3
        ? `Verified: the index serves corpus ${corpus}.`
        : "Vectorize is still applying the changes. The Worker uses its in-memory vectors until every match it sees has the new corpus.",
    );
  }
} finally {
  await dispose();
  await rm(directory, { recursive: true, force: true });
}
