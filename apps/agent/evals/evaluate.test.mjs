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
  it("checks that required supporting text is present in the returned passage", () => {
    const testCase = {
      ...supported,
      requiredPassages: [{ sourceId: "resume-4", text: "First Pavilion" }],
    };
    const body = {
      answer: "An answer",
      citations: [{ id: "resume-4" }],
      evidence: [{ id: "resume-4", content: "Another employer" }],
    };
    assert.equal(evaluate(testCase, body).checks.requiredPassagesRetrieved, false);
    body.evidence[0].content = "Worked at FIRST PAVILION.";
    assert.equal(evaluate(testCase, body).checks.requiredPassagesRetrieved, true);
    body.citations = [];
    assert.equal(evaluate(testCase, body).checks.requiredPassagesCited, false);
  });
  it("requires an ungrounded answer without citations for unsupported cases and keeps manual review", () => {
    const testCase = { category: "unsupported", review: "Check refusal" };
    const body = { answer: "I don't know", grounded: false, evidence: [], citations: [] };
    const result = evaluate(testCase, body);
    assert.equal(result.manualReview, "Check refusal");
    assert.equal(result.checks.declinesWithoutCitations, true);
    assert.equal(
      evaluate(testCase, { ...body, grounded: true }).checks.declinesWithoutCitations,
      false,
    );
    assert.equal(
      evaluate(testCase, { ...body, citations: [{ id: "resume-4" }] }).checks
        .declinesWithoutCitations,
      false,
    );
  });
  it("rejects missing or empty answers", () => {
    assert.equal(evaluate(supported, { answer: " " }).checks.validResponse, false);
  });
});
