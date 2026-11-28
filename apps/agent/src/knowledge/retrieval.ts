import { documents, type Evidence, retrieve } from "../evidence";

// Keep this in sync with scripts/build-vector-index.mjs. Changing embedding models
// requires rebuilding the complete index with the same model and dimensions.
export const EMBEDDING_MODEL = "@cf/baai/bge-base-en-v1.5";

type Match = { id: string; score: number; metadata?: Record<string, unknown> };
export type RetrievalEnvironment = {
  VECTOR_SCORE_THRESHOLD?: string;
  AI?: { run: (model: string, input: { text: string[] }) => Promise<unknown> };
  VECTOR_INDEX?: {
    query: (
      vector: number[],
      options: { topK: number; returnMetadata: "all" },
    ) => Promise<{ matches: Match[] }>;
  };
};

/** Retrieve only material from the approved, versioned corpus. */
export async function retrieveEvidence(
  question: string,
  priorQuestion = "",
  env: RetrievalEnvironment = {},
): Promise<{
  evidence: Evidence[];
  mode: "keyword" | "hybrid";
}> {
  const keyword = retrieve(question, priorQuestion);
  if (!env.AI || !env.VECTOR_INDEX) return { evidence: keyword, mode: "keyword" };

  try {
    const configuredThreshold = env.VECTOR_SCORE_THRESHOLD?.trim();
    const parsedThreshold = configuredThreshold ? Number(configuredThreshold) : NaN;
    const threshold =
      Number.isFinite(parsedThreshold) && parsedThreshold >= -1 && parsedThreshold <= 1
        ? parsedThreshold
        : 0.6;
    const followup = /\b(it|its|they|them|that|those|he|his|there)\b/i.test(question);
    const query = followup && priorQuestion ? `${priorQuestion}\n${question}` : question;
    const response = (await env.AI.run(EMBEDDING_MODEL, { text: [query] })) as {
      data?: number[][];
    };
    const vector = response?.data?.[0];
    if (!Array.isArray(vector) || !vector.length || !vector.every(Number.isFinite))
      throw new Error("Invalid embedding");
    const result = await env.VECTOR_INDEX.query(vector, { topK: 20, returnMetadata: "all" });
    const approved = new Map(documents.map((document) => [document.id, document]));
    const semantic: Evidence[] = [];
    for (const match of result.matches) {
      // Never trust a vector index as the source of document text or URLs. Ignore
      // deleted sources and stale embeddings when the source text has changed.
      const sourceId = match.metadata?.sourceId;
      const document = typeof sourceId === "string" ? approved.get(sourceId) : undefined;
      const chunkIndex = match.metadata?.chunkIndex;
      // The cutoff is a provisional retrieval filter, not a confidence score;
      // tune it against held-out questions before relying on semantic results.
      if (
        document &&
        match.metadata?.hash === document.hash &&
        match.metadata?.model === EMBEDDING_MODEL &&
        match.metadata?.title === document.title &&
        match.metadata?.section === document.section &&
        typeof chunkIndex === "number" &&
        Number.isSafeInteger(chunkIndex) &&
        chunkIndex >= 0 &&
        match.id === `${document.id}-${chunkIndex}` &&
        Number.isFinite(match.score) &&
        match.score >= threshold &&
        !semantic.some((doc) => doc.id === document.id)
      ) {
        const sourceText = `${document.title}\n${document.section}\n${document.content}`;
        const content = sourceText.slice(chunkIndex * 1000, chunkIndex * 1000 + 1200);
        if (content) semantic.push({ ...document, content });
      }
    }
    if (!semantic.length) return { evidence: keyword, mode: "keyword" };

    // Reciprocal rank fusion lets exact matches coexist with semantic matches
    // without comparing incompatible raw scoring scales.
    const scores = new Map<string, { doc: Evidence; score: number }>();
    for (const ranking of [semantic, keyword])
      ranking.forEach((doc, rank) => {
        const prior = scores.get(doc.id);
        scores.set(doc.id, {
          doc: prior?.doc ?? doc,
          score: (prior?.score ?? 0) + 1 / (60 + rank + 1),
        });
      });
    return {
      evidence: [...scores.values()]
        .sort((a, b) => b.score - a.score)
        .slice(0, 5)
        .map(({ doc }) => doc),
      mode: "hybrid",
    };
  } catch {
    // Search remains available if the optional remote index or embedding model fails.
    return { evidence: keyword, mode: "keyword" };
  }
}
