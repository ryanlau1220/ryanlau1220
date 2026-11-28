# Knowledge retrieval

The approved documents produced by `scripts/ingest.mjs` are the source of truth. Keyword retrieval works without additional services. When a `VECTOR_INDEX` Vectorize binding and Workers AI are available, retrieval also embeds the query and fuses semantic and keyword rankings. It returns approved source content only: index records are checked against the current source ID, content hash, title, section, and embedding model before use. If the service fails, retrieval falls back to keyword search.

## Optional semantic index

1. Run the normal ingest step. Create a Vectorize index with 768 dimensions and cosine similarity. Do not use a production index for experiments.
2. Set `CLOUDFLARE_ACCOUNT_ID` and an API token with permission to run Workers AI in the environment. Do not commit these values. Run `node scripts/build-vector-index.mjs /tmp/agent-vectors.ndjson`. This makes paid or quota-limited embedding requests, but does not create or upload an index.
3. Run `wrangler vectorize upsert INDEX_NAME --file /tmp/agent-vectors.ndjson` from the agent folder. Add a Vectorize binding named `VECTOR_INDEX` for that index in the appropriate Wrangler environment. Remove the temporary vector file afterward.
4. Re-run ingest, rebuild the vector file, and upsert when approved content changes. Stale entries are ignored, although they should also be deleted from Vectorize to keep the index tidy. A different embedding model or chunking scheme requires rebuilding the index and may require a new index.

The experimental cosine similarity cutoff defaults to 0.6 and can be set with the `VECTOR_SCORE_THRESHOLD` Worker variable (between -1 and 1). This starting value was chosen from a handful of local embedding observations, not calibrated against a representative dataset. A similarity score is not a confidence score or proof of factual support. Evaluate retrieval and grounded answers with held-out questions, including irrelevant and adversarial questions, and tune the cutoff before relying on semantic search. Source text, question text and embeddings sent to Cloudflare are subject to that service's terms and usage limits.
