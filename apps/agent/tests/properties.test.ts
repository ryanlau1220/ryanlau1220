import { agentMessages, type ChatMessage } from "@workspace/api/agent";
import { CONTEXT_MESSAGES, MAX_BODY_BYTES, MAX_MESSAGE_CHARS } from "@workspace/api/agent-protocol";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createAnswerSurface, isAnswerSurface } from "../src/a2ui";
import { requestHistory } from "../src/conversation";
import { documents, retrieve } from "../src/evidence";
import { chunkSources, corpusVersion, EMBEDDING_DIMENSIONS } from "../src/knowledge/chunks";
import { retrieveEvidence } from "../src/knowledge/retrieval";

// Replay a failure with the seed and path printed by fast-check:
//   FC_SEED=<seed> FC_PATH=<path> pnpm --filter personal-agent exec vitest run --config tests/vitest.config.ts properties -t "<test name>"
const runs = Number(process.env.FC_RUNS) || 1000;
const seed = process.env.FC_SEED ? Number(process.env.FC_SEED) : undefined;
const path = process.env.FC_PATH;
const base = { numRuns: runs, seed, path };

const approvedIds = new Set(documents.map((doc) => doc.id));
const chunks = chunkSources(documents);
const encoder = new TextEncoder();

describe("keyword retrieval properties", () => {
  it("returns at most five distinct approved sources, deterministically", () => {
    fc.assert(
      fc.property(fc.string({ unit: "binary" }), fc.string(), (question, prior) => {
        const first = retrieve(question, prior);
        expect(first.length).toBeLessThanOrEqual(5);
        expect(new Set(first.map((doc) => doc.id)).size).toBe(first.length);
        for (const doc of first) expect(documents).toContain(doc);
        expect(retrieve(question, prior)).toEqual(first);
      }),
      base,
    );
  });
});

const axisOf = (text: string) => {
  const index = documents.findIndex((doc) => text.startsWith(`${doc.title}\n${doc.section}\n`));
  if (index >= 0) return index;
  let hash = 0;
  for (const character of text) hash = (hash * 31 + character.charCodeAt(0)) % EMBEDDING_DIMENSIONS;
  return hash;
};
const unit = (axis: number) =>
  Array.from({ length: EMBEDDING_DIMENSIONS }, (_, i) => (i === axis ? 1 : 0));
const embedder = {
  run: async (_model: string, input: { text: string[] }) => ({
    data: input.text.map((text) => unit(axisOf(text))),
  }),
};

describe("hybrid retrieval properties", () => {
  const knownIds = chunks.map((chunk) => chunk.id);
  const knownId = fc.constantFrom(...knownIds);
  const validScore = fc.double({ min: -1, max: 1, noNaN: true });
  const idArbitrary = fc.oneof(knownId, fc.string({ maxLength: 12 }));
  const matches = fc.oneof(
    fc.array(fc.record({ id: knownId, score: validScore, matching: fc.constant(true) }), {
      minLength: 1,
      maxLength: 25,
    }),
    fc.array(
      fc.record({
        id: idArbitrary,
        score: fc.oneof(validScore, fc.constant(Number.NaN)),
        matching: fc.boolean(),
      }),
      { maxLength: 25 },
    ),
  );

  it("cites only approved sources, caps the result, and is deterministic", async () => {
    const corpus = await corpusVersion(chunks);
    const known = new Set(knownIds);
    await fc.assert(
      fc.asyncProperty(
        fc.string({ unit: "binary", maxLength: 80 }),
        fc.string({ maxLength: 80 }),
        fc.option(matches, { nil: undefined }),
        fc.oneof(
          fc.constantFrom("", "x", "-5", "NaN", "0", "0.45"),
          fc.double({ min: -1, max: 1, noNaN: true }).map(String),
        ),
        async (question, prior, indexMatches, threshold) => {
          const env = {
            AI: embedder,
            VECTOR_SCORE_THRESHOLD: threshold,
            ...(indexMatches && {
              VECTOR_INDEX: {
                query: async () => ({
                  matches: indexMatches.map(({ id, score, matching }) => ({
                    id,
                    score,
                    metadata: { corpus: matching ? corpus : "other" },
                  })),
                }),
                getByIds: async (ids: string[]) => ids.map((id) => ({ id, metadata: { corpus } })),
              },
            }),
          };
          const first = await retrieveEvidence(question, prior, env);
          const usesIndex =
            indexMatches?.length &&
            indexMatches.every(
              ({ id, score, matching }) => known.has(id) && Number.isFinite(score) && matching,
            );
          expect(first.index).toBe(usesIndex ? "vectorize" : "memory");
          expect(first.evidence.length).toBeLessThanOrEqual(5);
          expect(new Set(first.evidence.map((doc) => doc.id)).size).toBe(first.evidence.length);
          for (const doc of first.evidence) {
            const source = documents.find((item) => item.id === doc.id);
            expect(source, `unapproved source ${doc.id}`).toBeDefined();
            // Text comes from the approved source, never from the index.
            expect(source?.content.includes(doc.content)).toBe(true);
            expect(approvedIds.has(doc.id)).toBe(true);
          }
          expect(await retrieveEvidence(question, prior, env)).toEqual(first);
        },
      ),
      { ...base, numRuns: Math.min(runs, 300) },
    );
  });
});

describe("chunking properties", () => {
  const sources = fc.array(
    fc.record({
      id: fc.stringMatching(/^[a-z]{1,6}$/),
      title: fc.string({ maxLength: 20 }),
      section: fc.string({ maxLength: 20 }),
      content: fc.string({ maxLength: 4000 }),
    }),
    { maxLength: 4 },
  );
  it("covers every source completely, within the window, with unique chunk ids", () => {
    fc.assert(
      fc.property(
        sources.map((items) => items.map((item, index) => ({ ...item, id: `${item.id}${index}` }))),
        (items) => {
          const result = chunkSources(items);
          expect(new Set(result.map((chunk) => chunk.id)).size).toBe(result.length);
          for (const item of items) {
            const own = result.filter((chunk) => chunk.sourceId === item.id);
            expect(own.length).toBeGreaterThan(0);
            expect(own.every((chunk) => chunk.content.length <= 1200)).toBe(true);
            // Windows overlap by 200 characters, so stitching them reproduces the source.
            const stitched = own
              .map((chunk, index) => (index === 0 ? chunk.content : chunk.content.slice(200)))
              .join("");
            expect(stitched).toBe(item.content);
          }
        },
      ),
      base,
    );
  });
});

describe("conversation bound properties", () => {
  const message = fc.record({
    role: fc.constantFrom<"user" | "assistant">("user", "assistant"),
    content: fc
      .oneof(
        fc.string({ unit: "grapheme", maxLength: 2500 }),
        // Leading whitespace that clipping can leave as the only visible text.
        fc
          .tuple(fc.nat(2100), fc.string({ minLength: 1, maxLength: 40 }))
          .map(([padding, text]) => " ".repeat(padding) + text),
      )
      .filter((text) => text.trim() !== ""),
  });
  const history = fc
    .tuple(
      fc.array(message, { maxLength: 14 }),
      fc.string({ maxLength: 40 }).filter((text) => text.trim() !== ""),
    )
    .map(([items, last]): ChatMessage[] => [...items, { role: "user", content: last }]);

  it("always yields a request the Worker accepts", () => {
    fc.assert(
      fc.property(history, fc.string({ unit: "binary-ascii", maxLength: 2048 }), (items, token) => {
        const selected = requestHistory(items, token);
        expect(selected.length).toBeGreaterThan(0);
        expect(selected.length).toBeLessThanOrEqual(CONTEXT_MESSAGES);
        expect(selected[0].role).toBe("user");
        expect(selected.at(-1)).toEqual({
          role: "user",
          content: items.at(-1)?.content,
        });
        expect(selected.every((item) => item.content.length <= MAX_MESSAGE_CHARS)).toBe(true);
        expect(agentMessages.safeParse(selected).success).toBe(true);
        const bytes = encoder.encode(
          JSON.stringify({ messages: selected, turnstileToken: token, a2uiAction: undefined }),
        ).byteLength;
        expect(bytes).toBeLessThanOrEqual(MAX_BODY_BYTES);
      }),
      base,
    );
  });
});

describe("answer surface properties", () => {
  const suggestions = fc.array(fc.oneof(fc.string({ maxLength: 200 }), fc.anything()), {
    maxLength: 8,
  });
  it("builds a bounded surface that the server accepts", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 300 }),
        suggestions,
        fc.constantFrom("text", "card", "other"),
        fc.anything(),
        (answer, items, layout, candidate) => {
          const surface = createAnswerSurface(answer, items, layout, candidate);
          expect(surface).toHaveLength(3);
          const update = surface[2];
          if (!("updateComponents" in update)) throw new Error("missing component update");
          const components = update.updateComponents.components as Record<string, unknown>[];
          expect(components.length).toBeLessThanOrEqual(20);
          const buttons = components.filter((component) => component.component === "Button");
          expect(buttons.length).toBeLessThanOrEqual(3);
          for (const button of buttons) {
            const question = (button.action as { event: { context: { question: string } } }).event
              .context.question;
            expect(question.length).toBeGreaterThanOrEqual(3);
            expect(question.length).toBeLessThanOrEqual(160);
          }
          expect(isAnswerSurface(surface, answer)).toBe(true);
        },
      ),
      base,
    );
  });
});
