import cases from "./cases.json" with { type: "json" };

const selected = process.env.AGENT_EVAL_CASE
  ? cases.filter(({ id }) => id === process.env.AGENT_EVAL_CASE)
  : cases;
if (!selected.length) throw new Error("Unknown AGENT_EVAL_CASE");

export default {
  description: "Mechanical checks for the local Agent and its versioned answer fixtures",
  sharing: false,
  prompts: ["{{caseId}}"],
  providers: ["file://./promptfoo-provider.mjs"],
  tests: selected.map(({ id, review }) => ({
    description: `${id} · ${review}`,
    vars: { caseId: id },
    assert: [{ type: "javascript", value: "file://./promptfoo-assert.mjs" }],
  })),
};
