import { documents, type Evidence, retrieve } from "../evidence";
import {
  type Chunk,
  chunkSources,
  corpusVersion,
  cosine,
  EMBEDDING_MODEL,
  isEmbedding,
} from "./chunks";

type Embedder = {
  run: (
    model: string,
    input: { text: string[] },
    options?: { gateway?: { id: string }; signal?: AbortSignal },
  ) => Promise<unknown>;
};
type Match = { id: string; score: number; metadata?: Record<string, unknown> };
type VectorIndex = {
  query: (
    vector: number[],
    options: { topK: number; returnMetadata: "all" },
  ) => Promise<{ matches: Match[] }>;
  getByIds: (ids: string[]) => Promise<{ id: string; metadata?: Record<string, unknown> }[]>;
};
export type RetrievalEnvironment = {
  AI?: Embedder;
  VECTOR_INDEX?: VectorIndex;
  VECTOR_SCORE_THRESHOLD?: string;
  AI_GATEWAY_ID?: string;
};
export type Retrieval = {
  evidence: Evidence[];
  /** "hybrid" means keyword and semantic matches were fused. */
  mode: "keyword" | "hybrid";
  queryVector?: number[];
  /** Which vectors semantic search used, when it ran. */
  index?: "vectorize" | "memory";
  /** Why the preferred search path was not used. */
  note?: string;
};

// A noise filter, not a confidence score: answerable and unanswerable questions overlap in
// score. Measured for bge-m3 with `pnpm eval:retrieval`; recalibrate when the model changes.
const DEFAULT_THRESHOLD = 0.45;
const BATCH_SIZE = 50;

const chunks = chunkSources(documents);
const chunksById = new Map(chunks.map((chunk) => [chunk.id, chunk]));
const sources = new Map(documents.map((document) => [document.id, document]));
let version: Promise<string> | undefined;
let memoryVectors: number[][] | undefined;

type Scored = { chunk: Chunk; score: number };

async function embed(
  ai: Embedder,
  texts: string[],
  gateway?: string,
  signal?: AbortSignal,
): Promise<number[][]> {
  const vectors: number[][] = [];
  for (let offset = 0; offset < texts.length; offset += BATCH_SIZE) {
    signal?.throwIfAborted();
    const batch = texts.slice(offset, offset + BATCH_SIZE);
    const response = (await ai.run(
      EMBEDDING_MODEL,
      { text: batch },
      gateway || signal
        ? { ...(gateway ? { gateway: { id: gateway } } : {}), ...(signal ? { signal } : {}) }
        : undefined,
    )) as { data?: unknown };
    signal?.throwIfAborted();
    const data = response?.data;
    if (!Array.isArray(data) || data.length !== batch.length || !data.every(isEmbedding))
      throw new Error("Invalid embedding response");
    vectors.push(...data);
  }
  return vectors;
}

/** Exact search over the approved chunks, which are embedded once per Worker instance. */
async function searchMemory(
  ai: Embedder,
  vector: number[],
  gateway?: string,
  signal?: AbortSignal,
): Promise<Scored[]> {
  signal?.throwIfAborted();
  if (!memoryVectors)
    memoryVectors = await embed(
      ai,
      chunks.map((chunk) => chunk.text),
      gateway,
      signal,
    );
  const vectors = memoryVectors;
  return chunks.map((chunk, index) => ({ chunk, score: cosine(vector, vectors[index]) }));
}

/**
 * Use Vectorize only when every match was built from the sources deployed with this Worker.
 * Text and links always come from the approved sources, never from the index.
 */
async function verifiedCorpus(index: VectorIndex, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!version) version = corpusVersion(chunks);
  const deployed = await version;
  signal?.throwIfAborted();
  // Validate the entire expected corpus, not only top matches: a newly deployed
  // corpus can otherwise appear current while missing its most relevant chunks.
  for (let offset = 0; offset < chunks.length; offset += 20) {
    signal?.throwIfAborted();
    const expected = chunks.slice(offset, offset + 20);
    const found = await index.getByIds(expected.map((chunk) => chunk.id));
    signal?.throwIfAborted();
    const byId = new Map(found.map((item) => [item.id, item]));
    if (expected.some((chunk) => byId.get(chunk.id)?.metadata?.corpus !== deployed))
      return undefined;
  }
  return deployed;
}

async function searchIndex(
  index: VectorIndex,
  vector: number[],
  deployed: string,
  signal?: AbortSignal,
): Promise<Scored[] | undefined> {
  signal?.throwIfAborted();
  const { matches } = await index.query(vector, { topK: 20, returnMetadata: "all" });
  signal?.throwIfAborted();
  const scored: Scored[] = [];
  for (const match of matches) {
    const chunk = chunksById.get(match.id);
    if (!chunk || match.metadata?.corpus !== deployed || !Number.isFinite(match.score))
      return undefined;
    scored.push({ chunk, score: match.score });
  }
  return scored.length ? scored : undefined;
}

/** Retrieve only material from the approved, versioned corpus. */
export async function retrieveEvidence(
  question: string,
  priorQuestion = "",
  env: RetrievalEnvironment = {},
  signal?: AbortSignal,
  returnQueryVector = false,
): Promise<Retrieval> {
  signal?.throwIfAborted();
  const keyword = retrieve(question, priorQuestion);
  if (!env.AI) return { evidence: keyword, mode: "keyword" };
  const configured = Number(env.VECTOR_SCORE_THRESHOLD?.trim() || Number.NaN);
  const threshold =
    Number.isFinite(configured) && configured >= -1 && configured <= 1
      ? configured
      : DEFAULT_THRESHOLD;
  const followup = /\b(it|its|they|them|that|those|he|his|there)\b/i.test(question);
  const query = followup && priorQuestion ? `${priorQuestion}\n${question}` : question;

  let queryVector: number[] | undefined;
  let scored: Scored[] | undefined;
  let index: Retrieval["index"];
  let note: string | undefined;
  try {
    // Both reads can start together. Querying still requires the verified corpus and embedding.
    const verification = env.VECTOR_INDEX
      ? verifiedCorpus(env.VECTOR_INDEX, signal).then(
          (corpus) => ({ corpus, note: "index out of date" }),
          () => ({ corpus: undefined, note: "index unavailable" }),
        )
      : undefined;
    const [vector] = await embed(env.AI, [query], env.AI_GATEWAY_ID, signal);
    if (returnQueryVector) queryVector = vector;
    if (env.VECTOR_INDEX) {
      try {
        const result = await verification;
        signal?.throwIfAborted();
        if (result?.corpus) {
          scored = await searchIndex(env.VECTOR_INDEX, vector, result.corpus, signal);
        }
        if (scored) index = "vectorize";
        else note = result?.note;
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof Error && error.name === "AbortError") throw error;
        note = "index unavailable";
      }
    }
    if (!scored) {
      scored = await searchMemory(env.AI, vector, env.AI_GATEWAY_ID, signal);
      index = "memory";
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof Error && error.name === "AbortError") throw error;
    // Keyword search still answers if the embedding model is unavailable.
    return {
      evidence: keyword,
      mode: "keyword",
      note: "semantic search unavailable",
      ...(queryVector && { queryVector }),
    };
  }

  const semantic: Evidence[] = [];
  for (const { chunk, score } of scored.sort((a, b) => b.score - a.score)) {
    const source = sources.get(chunk.sourceId);
    if (source && score >= threshold && !semantic.some((doc) => doc.id === source.id))
      semantic.push({ ...source, content: chunk.content });
  }
  if (!semantic.length)
    return { evidence: keyword, mode: "keyword", index, note, ...(queryVector && { queryVector }) };

  // Reciprocal rank fusion lets exact matches coexist with semantic matches
  // without comparing incompatible raw scoring scales.
  const fused = new Map<string, { doc: Evidence; score: number }>();
  for (const ranking of [semantic, keyword])
    ranking.forEach((doc, rank) => {
      const prior = fused.get(doc.id);
      fused.set(doc.id, {
        // Keep the full approved source if keyword search selected it; the
        // strongest semantic chunk may omit an exact match elsewhere.
        doc: prior && ranking === keyword ? doc : (prior?.doc ?? doc),
        score: (prior?.score ?? 0) + 1 / (60 + rank + 1),
      });
    });
  return {
    evidence: [...fused.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, 5)
      .map(({ doc }) => doc),
    mode: "hybrid",
    ...(queryVector && { queryVector }),
    index,
    note,
  };
}
