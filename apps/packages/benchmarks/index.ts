export const RETRIEVAL_BENCHMARK = "agent-keyword-retrieval";

const sha = /^[0-9a-f]{40}$/;
const datasetHash = /^[0-9a-f]{64}$/;
const runId = /^\d{1,20}\.\d{1,6}$/;
const environments = /^github-actions\/[A-Za-z]+\/v\d+\.\d+\.\d+$/;

export interface RetrievalRun {
  schemaVersion: 1;
  benchmark: typeof RETRIEVAL_BENCHMARK;
  status: "passed" | "regressed" | "failed";
  run: { id: string; commit: string; timestamp: string; environment: string };
  datasetSha256?: string;
  cases?: number;
  answerable?: number;
  recallHits?: { 1: number; 3: number; 5: number };
  unanswerableWithEvidence?: number;
  unanswerable?: number;
}

function record(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("Expected a benchmark record");
  }
  return input as Record<string, unknown>;
}

function requiredString(value: unknown, pattern: RegExp) {
  if (typeof value !== "string" || !pattern.test(value))
    throw new Error("Invalid benchmark metadata");
  return value;
}

function count(value: unknown, max: number): number {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0 || value > max) {
    throw new Error("Invalid benchmark count");
  }
  return value;
}

/** Select the public fields from a CI record. Unknown fields never survive publication. */
export function sanitizeRetrievalRun(input: unknown): RetrievalRun {
  const value = record(input);
  if (
    value.schemaVersion !== 1 ||
    value.benchmark !== RETRIEVAL_BENCHMARK ||
    (value.status !== "passed" && value.status !== "regressed" && value.status !== "failed")
  ) {
    throw new Error("Unsupported benchmark record");
  }
  const meta = record(value.run);
  const timestamp = requiredString(meta.timestamp, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/);
  if (new Date(timestamp).toISOString() !== timestamp) throw new Error("Invalid benchmark date");
  const result: RetrievalRun = {
    schemaVersion: 1,
    benchmark: RETRIEVAL_BENCHMARK,
    status: value.status,
    run: {
      id: requiredString(meta.id, runId),
      commit: requiredString(meta.commit, sha),
      timestamp,
      environment: requiredString(meta.environment, environments),
    },
  };
  if (result.status === "failed") return result;

  const cases = count(value.cases, 10_000);
  const answerable = count(value.answerable, cases);
  const unanswerable = count(value.unanswerable, cases - answerable);
  if (!answerable || answerable + unanswerable !== cases)
    throw new Error("Inconsistent sample sizes");
  const hits = record(value.recallHits);
  const topFive = count(hits["5"], answerable);
  const topThree = count(hits["3"], topFive);
  return {
    ...result,
    datasetSha256: requiredString(value.datasetSha256, datasetHash),
    cases,
    answerable,
    unanswerable,
    recallHits: { 1: count(hits["1"], topThree), 3: topThree, 5: topFive },
    unanswerableWithEvidence: count(value.unanswerableWithEvidence, unanswerable),
  };
}

/** Lexically first keys represent the newest runs, so R2 listing needs no mutable manifest. */
export function retrievalRunKey(run: RetrievalRun) {
  const order = String(9999999999999 - Date.parse(run.run.timestamp)).padStart(13, "0");
  return `${RETRIEVAL_BENCHMARK}/${order}-${run.run.id}.json`;
}
