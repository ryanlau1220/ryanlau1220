---

title: Agent answer evaluation
description: Run the versioned Agent fixtures and review the evidence behind the answers.
---

The answer dataset covers supported facts, follow-ups, questions outside scope, and responses that need to handle untrusted instructions. The same fixture set runs through the existing evaluation script and the optional Promptfoo adapter.

From `apps/`, start the local Agent Worker with its documented Turnstile test keys and run `pnpm --filter personal-agent eval:promptfoo` with Node.js 24.15 or later on the 24 release line. Set `AGENT_EVAL_CASE=identity` to run one fixture. The default endpoint is `http://127.0.0.1:3002`. Use `AGENT_EVAL_URL` for a different loopback endpoint. Live local runs consume the configured Workers AI quota. The adapter was verified with a synthetic local response.

Mechanical checks verify that required evidence was retrieved, citations refer to the evidence returned by Agent, and selected passages appear when expected. Review each answer manually for factual accuracy, citation support, scope, and unsupported assumptions before reporting accuracy. Keep raw prompts and answers in local evaluation reports. [Promptfoo JavaScript providers](https://www.promptfoo.dev/docs/providers/custom-api/)

## December 25, 2026 evaluation

The 19-case run used an isolated local Worker and live Workers AI. Eighteen cases passed the mechanical checks on the first attempt. One request was interrupted by a local Worker reload during a build and passed when retried. Review of the answers identified a degree start date worded as a future event. A targeted repeat with the UTC date included in the model context described the study period as ongoing.

The 18 completed first-attempt cases reported a median Worker answer duration of 9.54 s and a maximum of 22.97 s. The interval starts after request admission and ends at the completed answer or refusal.

In a separate three-request AG-UI lab sample, the first run event arrived in 23–80 ms. The structured catalogue answer arrived in 84 ms. The two generated answers arrived in 17.94 s and 19.57 s, beyond the provisional three-second target. The usable answer is the first validated answer snapshot, after citation checks.
