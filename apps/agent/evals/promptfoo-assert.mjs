import cases from "./cases.json" with { type: "json" };
import { evaluate } from "./evaluate.mjs";

export default function check(output, { vars }) {
  const testCase = cases.find(({ id }) => id === vars.caseId);
  if (!testCase) return { pass: false, score: 0, reason: "Unknown Agent evaluation case." };
  const { checks } = evaluate(testCase, typeof output === "string" ? JSON.parse(output) : output);
  const failed = Object.entries(checks).filter(([, passed]) => !passed);
  return {
    pass: failed.length === 0,
    score: 1 - failed.length / Object.keys(checks).length,
    reason: failed.length
      ? `Failed mechanical checks: ${failed.map(([name]) => name).join(", ")}. ${testCase.review}`
      : `Mechanical checks passed. Manual review: ${testCase.review}`,
  };
}
