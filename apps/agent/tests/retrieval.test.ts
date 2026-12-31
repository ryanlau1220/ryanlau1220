import { beforeEach, describe, expect, it, vi } from "vitest";
import { documents, retrieve } from "../src/evidence";
import { chunkSources, corpusVersion, EMBEDDING_DIMENSIONS } from "../src/knowledge/chunks";

const QUESTION = "What were Ryan's duties in his last role?";
const unit = (axis: number) =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === axis ? 1 : 0));
// Each source points along its own axis; the question points at the work-experience section.
const axisOf = (text: string) => {
  const index = documents.findIndex((doc) => text.startsWith(`${doc.title}\n${doc.section}\n`));
  return index < 0 ? documents.findIndex((doc) => doc.id === "resume-4") : index;
};
const embedder = () => ({
  run: vi.fn(async (_model: string, input: { text: string[] }) => ({
    data: input.text.map((text) => unit(axisOf(text))),
  })),
});
const chunks = chunkSources(documents);
const matchesFor = async (corpus?: string) => {
  const version = corpus ?? (await corpusVersion(chunks));
  return chunks.map((chunk) => ({
    id: chunk.id,
    score: chunk.sourceId === "resume-4" ? 0.9 : 0.1,
    metadata: { sourceId: chunk.sourceId, chunkIndex: chunk.chunkIndex, corpus: version },
  }));
};
const indexFor = (
  query: (
    vector: number[],
    options: { topK: number; returnMetadata: "all" },
  ) => Promise<{ matches: { id: string; score: number; metadata?: Record<string, unknown> }[] }>,
) => ({
  query,
  getByIds: vi.fn(async (ids: string[]) => {
    const corpus = await corpusVersion(chunks);
    return ids.map((id) => ({ id, metadata: { corpus } }));
  }),
});
// Each test gets a fresh module, so in-memory vectors from one test never leak into another.
let retrieveEvidence: typeof import("../src/knowledge/retrieval").retrieveEvidence;
beforeEach(async () => {
  vi.resetModules();
  ({ retrieveEvidence } = await import("../src/knowledge/retrieval"));
});

describe("knowledge retrieval", () => {
  it("finds the relevant résumé section for common career and skills wording", () => {
    const questions = [
      ["What companies has Ryan worked for?", "resume-4"],
      ["What projects has Ryan built?", "resume-5"],
      ["What frameworks does Ryan use?", "resume-3"],
      ["Is Ryan familiar with databases?", "resume-3"],
    ];
    for (const [question, sourceId] of questions) {
      expect(retrieve(question).map(({ id }) => id)).toContain(sourceId);
    }
    expect(retrieve("What is Ryan's blood type?")).toEqual([]);
  });
  it("uses keyword search alone when no embedding model is available", async () => {
    const result = await retrieveEvidence("What did Ryan do at First Pavilion?");
    expect(result).toMatchObject({ mode: "keyword" });
    expect(result.evidence.map((doc) => doc.id)).toContain("resume-4");
  });
  it("finds evidence that shares no keywords with the question using in-Worker vectors", async () => {
    const result = await retrieveEvidence(QUESTION, "", { AI: embedder() });
    expect(result).toMatchObject({ mode: "hybrid", index: "memory" });
    expect(result.evidence[0].id).toBe("resume-4");
  });
  it("embeds the approved chunks once per Worker instance", async () => {
    const AI = embedder();
    await retrieveEvidence(QUESTION, "", { AI });
    await retrieveEvidence("Where are diary photos stored?", "", { AI });
    const batches = AI.run.mock.calls.filter(([, input]) => input.text.length > 1);
    expect(batches).toHaveLength(1);
    expect(batches[0][1].text).toHaveLength(chunks.length);
  });
  it("does not share in-flight Workers AI calls across concurrent requests", async () => {
    const AI = embedder();
    await Promise.all([
      retrieveEvidence(QUESTION, "", { AI }),
      retrieveEvidence(QUESTION, "", { AI }),
    ]);
    const batches = AI.run.mock.calls.filter(([, input]) => input.text.length > 1);
    expect(batches).toHaveLength(2);
  });
  it("uses Vectorize when every match comes from the deployed sources", async () => {
    const AI = embedder();
    const query = vi.fn().mockResolvedValue({ matches: await matchesFor() });
    const result = await retrieveEvidence(QUESTION, "", { AI, VECTOR_INDEX: indexFor(query) });
    expect(result).toMatchObject({ mode: "hybrid", index: "vectorize" });
    expect(result.note).toBeUndefined();
    expect(result.evidence[0].id).toBe("resume-4");
    // Only the question is embedded; the index already holds the chunk vectors.
    expect(AI.run).toHaveBeenCalledTimes(1);
  });
  it("falls back to in-Worker vectors when the index was built from other sources", async () => {
    const query = vi.fn().mockResolvedValue({ matches: await matchesFor("old-corpus") });
    const result = await retrieveEvidence(QUESTION, "", {
      AI: embedder(),
      VECTOR_INDEX: indexFor(query),
    });
    expect(result).toMatchObject({ mode: "hybrid", index: "memory", note: "index out of date" });
    expect(result.evidence[0].id).toBe("resume-4");
  });
  it("falls back when the index is empty, has unknown vectors, or fails", async () => {
    const unknown = [{ id: "private-0", score: 0.99, metadata: { corpus: "x" } }];
    for (const query of [
      vi.fn().mockResolvedValue({ matches: [] }),
      vi.fn().mockResolvedValue({ matches: unknown }),
      vi.fn().mockRejectedValue(new Error("unavailable")),
    ]) {
      const result = await retrieveEvidence(QUESTION, "", {
        AI: embedder(),
        VECTOR_INDEX: indexFor(query),
      });
      expect(result.index).toBe("memory");
      expect(result.note).toMatch(/index (out of date|unavailable)/);
      expect(result.evidence.every((doc) => documents.some((d) => d.id === doc.id))).toBe(true);
    }
  });
  it("keeps keyword search when the embedding model fails", async () => {
    const result = await retrieveEvidence("What did Ryan do at First Pavilion?", "", {
      AI: { run: vi.fn().mockRejectedValue(new Error("unavailable")) },
    });
    expect(result).toMatchObject({ mode: "keyword", note: "semantic search unavailable" });
    expect(result.evidence.map((doc) => doc.id)).toContain("resume-4");
  });
  it("drops semantic matches below the threshold", async () => {
    const query = vi.fn().mockResolvedValue({ matches: await matchesFor() });
    const env = { AI: embedder(), VECTOR_INDEX: indexFor(query) };
    expect((await retrieveEvidence(QUESTION, "", env)).mode).toBe("hybrid");
    const strict = await retrieveEvidence(QUESTION, "", { ...env, VECTOR_SCORE_THRESHOLD: "0.95" });
    expect(strict).toMatchObject({ mode: "keyword", index: "vectorize" });
    const invalid = await retrieveEvidence(QUESTION, "", { ...env, VECTOR_SCORE_THRESHOLD: "x" });
    expect(invalid.mode).toBe("hybrid");
  });
  it("checks the corpus while the question embedding is in flight", async () => {
    const AI = embedder();
    const VECTOR_INDEX = indexFor(vi.fn().mockResolvedValue({ matches: await matchesFor() }));
    const original = AI.run.getMockImplementation()!;
    let releaseEmbedding = () => {};
    const embedding = new Promise<void>((resolve) => {
      releaseEmbedding = resolve;
    });
    AI.run.mockImplementation(async (...args) => {
      await embedding;
      return original(...args);
    });
    const result = retrieveEvidence(QUESTION, "", { AI, VECTOR_INDEX });
    try {
      await vi.waitFor(() => {
        expect(AI.run).toHaveBeenCalled();
        expect(VECTOR_INDEX.getByIds).toHaveBeenCalled();
      });
      expect(VECTOR_INDEX.query).not.toHaveBeenCalled();
    } finally {
      releaseEmbedding();
      await result;
    }
    expect(await result).toMatchObject({ mode: "hybrid", index: "vectorize" });
  });
  it("returns approved text, never text from the index", async () => {
    const query = vi.fn().mockResolvedValue({ matches: await matchesFor() });
    const result = await retrieveEvidence(QUESTION, "", {
      AI: embedder(),
      VECTOR_INDEX: indexFor(query),
    });
    for (const doc of result.evidence) {
      const approved = documents.find((d) => d.id === doc.id)!;
      expect(approved.content).toContain(doc.content);
      expect(doc.url).toBe(approved.url);
    }
  });
  it("falls back if a relevant chunk is missing even when all returned matches are current", async () => {
    const query = vi.fn().mockResolvedValue({ matches: await matchesFor() });
    const VECTOR_INDEX = indexFor(query);
    VECTOR_INDEX.getByIds.mockImplementation(async (ids) => {
      const corpus = await corpusVersion(chunks);
      return ids.filter((id) => id !== chunks[0].id).map((id) => ({ id, metadata: { corpus } }));
    });
    const result = await retrieveEvidence(QUESTION, "", { AI: embedder(), VECTOR_INDEX });
    expect(result).toMatchObject({ index: "memory", note: "index out of date" });
    expect(query).not.toHaveBeenCalled();
  });
  it("routes embedding requests through the configured AI Gateway", async () => {
    const AI = embedder();
    await retrieveEvidence(QUESTION, "", { AI, AI_GATEWAY_ID: "budget" });
    expect(AI.run).toHaveBeenCalledWith(expect.any(String), expect.any(Object), {
      gateway: { id: "budget" },
    });
  });
  it("does not begin retrieval when the request is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const AI = embedder();
    await expect(retrieveEvidence(QUESTION, "", { AI }, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(AI.run).not.toHaveBeenCalled();
  });
  it("passes the cancellation signal to Workers AI and does not fall back after abort", async () => {
    const controller = new AbortController();
    const AI = {
      run: vi.fn(async () => {
        controller.abort();
        throw new DOMException("Aborted", "AbortError");
      }),
    };
    await expect(
      retrieveEvidence(QUESTION, "", { AI, AI_GATEWAY_ID: "budget" }, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(AI.run).toHaveBeenCalledWith(expect.any(String), expect.any(Object), {
      gateway: { id: "budget" },
      signal: controller.signal,
    });
  });
  it("does not query or build fallback vectors when cancelled during index verification", async () => {
    const controller = new AbortController();
    const AI = embedder();
    const query = vi.fn();
    const VECTOR_INDEX = indexFor(query);
    VECTOR_INDEX.getByIds.mockImplementation(async () => {
      controller.abort();
      return [];
    });
    await expect(
      retrieveEvidence(QUESTION, "", { AI, VECTOR_INDEX }, controller.signal),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(query).not.toHaveBeenCalled();
    expect(AI.run).toHaveBeenCalledTimes(1);
  });
});

describe("chunking", () => {
  it("gives every chunk a stable unique ID within Vectorize limits", () => {
    const ids = chunks.map((chunk) => chunk.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => new TextEncoder().encode(id).byteLength <= 64)).toBe(true);
  });
  it("covers long sources with overlapping windows and no empty tail", () => {
    const long = { id: "long", title: "T", section: "S", content: "x".repeat(2500) };
    const parts = chunkSources([long]);
    expect(parts.map((part) => part.content.length)).toEqual([1200, 1200, 500]);
    expect(parts.every((part) => part.text.startsWith("T\nS\n"))).toBe(true);
  });
  it("changes the corpus version when any source text changes", async () => {
    const edited = documents.map((doc, i) =>
      i === 0 ? { ...doc, content: `${doc.content}!` } : doc,
    );
    expect(await corpusVersion(chunkSources(edited))).not.toBe(await corpusVersion(chunks));
    expect(await corpusVersion(chunkSources(documents))).toBe(await corpusVersion(chunks));
  });
});
