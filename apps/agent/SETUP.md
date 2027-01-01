# Agent setup

The agent is a React app served by a Cloudflare Worker. It answers questions about Ryan using the
[approved sources](#approved-sources) and the [shared Portfolio catalogue](../packages/portfolio-catalog/index.ts).
Exact catalogue questions use structured answers. Gemma 4 on Workers AI answers other supported
questions, and the Worker rejects citations to sources it did not retrieve. Conversation history stays in the browser tab. Chat requests include recent messages for context.

## Cloudflare resources

| Resource         | Name                                         | Binding                                      |
| ---------------- | -------------------------------------------- | -------------------------------------------- |
| Vectorize index  | `agent-knowledge` (1,024 dimensions, cosine) | `VECTOR_INDEX`                               |
| AI Gateway       | `my-agent`                                   | `AI_GATEWAY_ID` (used with `AI`)             |
| Turnstile widget | `agent_turnstile`                            | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |

The index dimensions must match the embedding model, `@cf/baai/bge-m3`. To recreate it:

```sh
pnpm exec cf vectorize create --name agent-knowledge --index-config-dimensions 1024 --index-config-metric cosine
```

## Agent interfaces

Validated answers carry A2UI 1.0 surface, data-model and component messages. The official React
renderer displays them; follow-up buttons send a validated A2UI action through the same protected
chat endpoint. See the [surface validator](src/a2ui.ts) for supported components and fallback behavior. The State panel shows the selected answer's messages.

The gateway is configured in the dashboard with a sliding quota of 100 requests per hour. Answer and embedding calls both count, so one question can consume multiple requests.

## Local development

From `apps/agent`:

```sh
cp .env.example .env
pnpm dev                         # http://localhost:3002
```

`.env` uses Cloudflare's published Turnstile test keys. Test requests must use a loopback URL. Local requests skip the AI
Gateway so testing does not use its hourly limit; set `AI_GATEWAY_ID=my-agent` to test it.

Workers AI and Vectorize have no local simulation, so `pnpm dev` uses the real services through
your Cloudflare credentials and counts against the account's daily Workers AI allowance. If the index is
missing or unreachable, the Worker searches the same sources in memory instead. Reading the
resume needs `pdftotext` (Poppler).

## Approved sources

[`pnpm ingest`](scripts/ingest.mjs) prepares the approved static corpus. The Agent also reads Diary revisions explicitly approved for Agent access.

After the sources change, rebuild the index:

```sh
pnpm index --dry-run   # show what would change
pnpm index             # embed changed sources, delete removed ones, then verify
```

## Production

The Turnstile site key is public, in `cloudflare.config.ts`. Set the secret key as a
Worker secret:

Add `TURNSTILE_SECRET_KEY` as a secret on the Agent Worker in the Cloudflare dashboard.

Without it, the chat refuses questions. The [release action](../../.github/actions/deploy-worker/action.yml) syncs the index before marking Agent deployed. The token needs **Vectorize Edit** and **Workers AI Read** and **Edit** for synchronization. For a manual deploy, run `./deploy.sh`.

## Evaluation

```sh
pnpm eval --url http://localhost:3002   # live answers to evals/cases.json
pnpm eval:retrieval                     # retrieval recall for evals/retrieval-cases.json
pnpm eval:retrieval --offline --holdout # additional labelled questions with keyword retrieval
```

Live answer and retrieval evaluations make Workers AI requests. `pnpm eval:retrieval --offline`
uses keyword retrieval without connecting to Cloudflare. `pnpm eval` sends Cloudflare's test
Turnstile token to a local Worker using test keys. Its citation checks verify that answers cite
retrieved sources. Review the printed answers for factual accuracy.

`AGENT_JUDGE_PROVIDER=<provider> pnpm eval:judge` grades only fictional calibration cases in
`evals/judge-cases.json`. Their proposed labels need human review; no judge accuracy has been
established. The optional weekly non-blocking run requires `RUN_AGENT_JUDGE=true`, an explicit
`AGENT_JUDGE_PROVIDER`, and an `AGENT_JUDGE_API_KEY` secret for an OpenAI-compatible provider.
It writes `tools/results/agent-judge.json`. It does not send Diary evidence to the judge.
