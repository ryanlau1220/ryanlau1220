import cases from "./judge-cases.json" with { type: "json" };

const provider = process.env.AGENT_JUDGE_PROVIDER;
if (!provider)
  throw new Error(
    "Set AGENT_JUDGE_PROVIDER explicitly before running the synthetic judge evaluation.",
  );

export default {
  description: "Synthetic judge calibration; proposed labels require human review",
  sharing: false,
  prompts: ["{{answer}}"],
  providers: ["echo"],
  tests: cases.map(({ id, query, context, answer, faithful }) => ({
    description: id,
    vars: { query, context, answer },
    assert: [
      {
        type: faithful ? "context-faithfulness" : "not-context-faithfulness",
        threshold: 1,
        provider,
      },
    ],
  })),
};
