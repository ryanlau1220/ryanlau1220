import assert from "node:assert/strict";
import { test } from "node:test";
import { retrievalRunKey, sanitizeRetrievalRun } from "./index.ts";

const sample = {
  schemaVersion: 1,
  benchmark: "agent-keyword-retrieval",
  status: "passed",
  run: {
    id: "1234.1",
    commit: "a".repeat(40),
    timestamp: "2026-12-20T12:40:00.000Z",
    environment: "github-actions/Linux/v24.14.0",
  },
  datasetSha256: "b".repeat(64),
  cases: 57,
  answerable: 49,
  recallHits: { 1: 26, 3: 32, 5: 33 },
  unanswerable: 8,
  unanswerableWithEvidence: 3,
};

test("publishes the known numeric fields and omits all raw input and extras", () => {
  assert.deepEqual(sanitizeRetrievalRun({ ...sample, transcript: "private data" }), sample);
  assert.deepEqual(sanitizeRetrievalRun({ ...sample, status: "regressed", raw: "private data" }), {
    ...sample,
    status: "regressed",
  });
  assert.deepEqual(sanitizeRetrievalRun({ ...sample, status: "failed" }), {
    schemaVersion: sample.schemaVersion,
    benchmark: sample.benchmark,
    run: sample.run,
    status: "failed",
  });
});

test("rejects impossible counts and sorts immutable history by newest first", () => {
  assert.throws(() => sanitizeRetrievalRun({ ...sample, recallHits: { 1: 40, 3: 32, 5: 33 } }));
  const old = sanitizeRetrievalRun(sample);
  const newer = sanitizeRetrievalRun({
    ...sample,
    run: { ...sample.run, id: "1234.2", timestamp: "2026-12-20T12:41:00.000Z" },
  });
  assert.ok(retrievalRunKey(newer) < retrievalRunKey(old));
});
