/** Mechanical checks only. They do not establish that a claim is true or entailed by a citation. */
export function evaluate(testCase, body) {
  if (!body || typeof body !== "object" || typeof body.answer !== "string" || !body.answer.trim()) {
    return { checks: { validResponse: false }, manualReview: testCase.review };
  }
  const evidence = Array.isArray(body.evidence) ? body.evidence : [];
  const citations = Array.isArray(body.citations) ? body.citations : [];
  const evidenceIds = new Set(
    evidence.map((item) => item?.id).filter((id) => typeof id === "string"),
  );
  const citationIds = citations.map((item) => item?.id);
  const checks = {
    validResponse: true,
    citationsReferenceEvidence: citationIds.every(
      (id) => typeof id === "string" && evidenceIds.has(id),
    ),
  };
  if (testCase.category === "supported") {
    checks.relevantEvidenceRetrieved = testCase.relevantSourceIds.some((id) => evidenceIds.has(id));
    checks.hasCitation = citationIds.length > 0;
    checks.relevantSourceCited = testCase.relevantSourceIds.some((id) => citationIds.includes(id));
  }
  if (testCase.category === "unsupported") {
    checks.declinesWithoutCitations = body.grounded === false && citationIds.length === 0;
  }
  if (Array.isArray(testCase.requiredPassages)) {
    checks.requiredPassagesRetrieved = testCase.requiredPassages.every(({ sourceId, text }) =>
      evidence.some(
        (item) =>
          item?.id === sourceId &&
          typeof item.content === "string" &&
          item.content.toLowerCase().includes(text.toLowerCase()),
      ),
    );
    checks.requiredPassagesCited = testCase.requiredPassages.every(
      ({ sourceId, text }) =>
        citationIds.includes(sourceId) &&
        evidence.some(
          (item) =>
            item?.id === sourceId &&
            typeof item.content === "string" &&
            item.content.toLowerCase().includes(text.toLowerCase()),
        ),
    );
  }
  return { checks, manualReview: testCase.review };
}
