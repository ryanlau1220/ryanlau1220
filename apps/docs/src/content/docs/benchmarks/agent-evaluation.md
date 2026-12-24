---

title: Agent answer evaluation
description: Run the versioned Agent fixtures and review the evidence behind the answers.
---

The answer dataset covers supported facts, follow-ups, questions outside scope, and responses that need to handle untrusted instructions. The same fixture set runs through the existing evaluation script and the optional Promptfoo adapter.

From `apps/`, start the local Agent Worker with its documented Turnstile test keys and run `pnpm --filter personal-agent eval:promptfoo` with Node.js 24.15 or later on the 24 release line. Set `AGENT_EVAL_CASE=identity` to run one fixture. The default endpoint is `http://127.0.0.1:3002`. Use `AGENT_EVAL_URL` for a different loopback endpoint. Live local runs consume the configured Workers AI quota. The adapter was verified with a synthetic local response.

Mechanical checks verify that required evidence was retrieved, citations refer to the evidence returned by Agent, and selected passages appear when expected. Review each answer manually for factual accuracy, citation support, scope, and unsupported assumptions before reporting accuracy. Keep raw prompts and answers in local evaluation reports. [Promptfoo JavaScript providers](https://www.promptfoo.dev/docs/providers/custom-api/)
