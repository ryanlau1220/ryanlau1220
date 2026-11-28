// Builds an NDJSON file for `wrangler vectorize upsert`. This script does not
// create an index, upload the file, or make any changes to a Cloudflare account.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const model = "@cf/baai/bge-base-en-v1.5";
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const token = process.env.CLOUDFLARE_API_TOKEN;
const output = process.argv[2];
if (!account || !token || !output) {
  console.error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN, then pass an output path.");
  process.exit(1);
}
const documents = JSON.parse(
  await readFile(new URL("../src/documents.generated.json", import.meta.url), "utf8"),
);
const chunks = [];
for (const document of documents) {
  // Small overlapping windows prevent long sections from exceeding the model's
  // input window, while keeping stable source IDs for citation and stale checks.
  const text = `${document.title}\n${document.section}\n${document.content}`;
  for (let offset = 0, index = 0; offset < text.length; offset += 1000, index++) {
    chunks.push({
      id: `${document.id}-${index}`,
      text: text.slice(offset, offset + 1200),
      sourceId: document.id,
      hash: document.hash,
      title: document.title,
      section: document.section,
      chunkIndex: index,
    });
  }
}
const vectors = [];
for (let offset = 0; offset < chunks.length; offset += 10) {
  const batch = chunks.slice(offset, offset + 10);
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(account)}/ai/run/${model}`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text: batch.map((chunk) => chunk.text) }),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok) throw new Error(`Embedding request failed: HTTP ${response.status}`);
  const json = await response.json();
  if (
    !json.success ||
    !Array.isArray(json.result?.data) ||
    json.result.data.length !== batch.length
  )
    throw new Error("Invalid embedding response");
  batch.forEach((chunk, i) => {
    const values = json.result.data[i];
    if (!Array.isArray(values) || values.length !== 768 || !values.every(Number.isFinite))
      throw new Error("Invalid embedding dimensions");
    vectors.push(
      JSON.stringify({
        id: chunk.id,
        values,
        metadata: {
          sourceId: chunk.sourceId,
          hash: chunk.hash,
          model,
          title: chunk.title,
          section: chunk.section,
          chunkIndex: chunk.chunkIndex,
        },
      }),
    );
  });
}
await writeFile(resolve(output), `${vectors.join("\n")}\n`, { mode: 0o600 });
console.log(`Prepared ${vectors.length} vectors from ${documents.length} approved sections.`);
