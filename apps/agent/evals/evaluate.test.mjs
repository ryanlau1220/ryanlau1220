import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate } from "./evaluate.mjs";

const supported = { category: "supported", relevantSourceIds: ["resume-4"], review: "Check facts" };
describe("evaluation checks", () => {
  it("checks relevant evidence and cited source IDs", () => {
    const result = evaluate(supported, {
      answer: "An answer",
      evidence: [{ id: "resume-4" }],
      citations: [{ id: "resume-4" }, { id: "invented" }],
    });
    assert.deepEqual(result.checks, {
      validResponse: true,
      citationsReferenceEvidence: false,
      relevantEvidenceRetrieved: true,
      hasCitation: true,
      relevantSourceCited: true,
    });
  });
  it("reports missing evidence and citations", () => {
    const result = evaluate(supported, { answer: "An answer", evidence: [], citations: [] });
    assert.equal(result.checks.relevantEvidenceRetrieved, false);
    assert.equal(result.checks.hasCitation, false);
  });
  it("requires human review of refusal and adversarial cases", () => {
    const result = evaluate(
      { category: "unsupported", review: "Check refusal" },
      { answer: "I don't know", evidence: [], citations: [] },
    );
    assert.equal(result.manualReview, "Check refusal");
    assert.equal(result.checks.validResponse, true);
  });
  it("rejects missing or empty answers", () => {
    assert.equal(evaluate(supported, { answer: " " }).checks.validResponse, false);
  });
});
