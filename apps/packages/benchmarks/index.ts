import { z } from "zod";

export const RETRIEVAL_BENCHMARK = "agent-keyword-retrieval";

const run = z.object({
  id: z.string().regex(/^\d{1,20}\.\d{1,6}$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  timestamp: z.iso.datetime({ precision: 3 }),
  environment: z.string().regex(/^github-actions\/[A-Za-z]+\/v\d+\.\d+\.\d+$/),
});
const metadata = {
  schemaVersion: z.literal(1),
  benchmark: z.literal(RETRIEVAL_BENCHMARK),
  run,
};
const count = z.int().min(0).max(10_000);
export const retrievalRunSchema = z.discriminatedUnion("status", [
  z.object({ ...metadata, status: z.literal("failed") }),
  z
    .object({
      ...metadata,
      status: z.enum(["passed", "regressed"]),
      datasetSha256: z.string().regex(/^[0-9a-f]{64}$/),
      cases: count,
      answerable: count.min(1),
      unanswerable: count,
      recallHits: z.object({ 1: count, 3: count, 5: count }),
      unanswerableWithEvidence: count,
    })
    .refine(
      ({ cases, answerable, unanswerable, recallHits, unanswerableWithEvidence }) =>
        cases === answerable + unanswerable &&
        recallHits[1] <= recallHits[3] &&
        recallHits[3] <= recallHits[5] &&
        recallHits[5] <= answerable &&
        unanswerableWithEvidence <= unanswerable,
      "Inconsistent retrieval sample sizes or counts",
    ),
]);

export type RetrievalRun = z.infer<typeof retrievalRunSchema>;

/** Select the public fields from a CI record. Unknown fields never survive publication. */
export function sanitizeRetrievalRun(input: unknown): RetrievalRun {
  return retrievalRunSchema.parse(input);
}

/** Lexically first keys represent the newest runs, so R2 listing needs no mutable manifest. */
export function retrievalRunKey(run: RetrievalRun) {
  const order = String(9999999999999 - Date.parse(run.run.timestamp)).padStart(13, "0");
  return `${RETRIEVAL_BENCHMARK}/${order}-${run.run.id}.json`;
}
