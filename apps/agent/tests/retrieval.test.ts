import { describe, expect, it, vi } from "vitest";
import { documents } from "../src/evidence";
import { EMBEDDING_MODEL, retrieveEvidence } from "../src/knowledge/retrieval";

describe("knowledge retrieval", () => {
  it("uses local keyword search when no index is configured", async () => {
    const result = await retrieveEvidence("What did Ryan do at First Pavilion?");
    expect(result.mode).toBe("keyword");
    expect(result.evidence.map((doc) => doc.id)).toContain("resume-4");
  });

  it("merges semantic matches only when their source and hash are approved", async () => {
    const document = documents.find((doc) => doc.id === "resume-4")!;
    const result = await retrieveEvidence("workplace responsibilities", "", {
      AI: { run: vi.fn().mockResolvedValue({ data: [[0.1, 0.2]] }) },
      VECTOR_INDEX: {
        query: vi.fn().mockResolvedValue({
          matches: [
            { id: "bad", score: 0.99, metadata: { sourceId: "private", hash: "fake" } },
            { id: "stale", score: 0.99, metadata: { sourceId: document.id, hash: "old" } },
            {
              id: `${document.id}-0`,
              score: 0.91,
              metadata: {
                sourceId: document.id,
                hash: document.hash,
                title: document.title,
                section: document.section,
                model: EMBEDDING_MODEL,
                chunkIndex: 0,
              },
            },
          ],
        }),
      },
    });
    expect(result.mode).toBe("hybrid");
    expect(result.evidence.map((doc) => doc.id)).toContain(document.id);
    expect(
      result.evidence.find((doc) => doc.id === document.id)!.content.length,
    ).toBeLessThanOrEqual(1200);
    expect(
      result.evidence.every((doc) => documents.some((approved) => approved.id === doc.id)),
    ).toBe(true);
  });

  it("falls back when the embedding service fails", async () => {
    const result = await retrieveEvidence("What did Ryan do at First Pavilion?", "", {
      AI: { run: vi.fn().mockRejectedValue(new Error("unavailable")) },
      VECTOR_INDEX: { query: vi.fn() },
    });
    expect(result.mode).toBe("keyword");
    expect(result.evidence.map((doc) => doc.id)).toContain("resume-4");
  });

  it("accepts an observed 0.70 semantic score by default and permits a stricter cutoff", async () => {
    const document = documents.find((doc) => doc.id === "resume-4")!;
    const env = {
      AI: { run: vi.fn().mockResolvedValue({ data: [[0.1, 0.2]] }) },
      VECTOR_INDEX: {
        query: vi.fn().mockResolvedValue({
          matches: [
            {
              id: `${document.id}-0`,
              score: 0.7,
              metadata: {
                sourceId: document.id,
                hash: document.hash,
                title: document.title,
                section: document.section,
                model: EMBEDDING_MODEL,
                chunkIndex: 0,
              },
            },
          ],
        }),
      },
    };
    expect((await retrieveEvidence("Which organization employed Ryan?", "", env)).mode).toBe(
      "hybrid",
    );
    expect(
      (
        await retrieveEvidence("Which organization employed Ryan?", "", {
          ...env,
          VECTOR_SCORE_THRESHOLD: "0.75",
        })
      ).mode,
    ).toBe("keyword");
    expect(
      (
        await retrieveEvidence("Which organization employed Ryan?", "", {
          ...env,
          VECTOR_SCORE_THRESHOLD: "invalid",
        })
      ).mode,
    ).toBe("hybrid");
  });
});
