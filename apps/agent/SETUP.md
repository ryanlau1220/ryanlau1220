# Agent setup

The agent is a React app served by a Cloudflare Worker. It answers questions about Ryan using the
[approved sources](#approved-sources) and the [shared Portfolio catalogue](../packages/portfolio-catalog/index.ts).
Exact catalogue questions use structured answers. Gemma 4 on Workers AI answers other supported
questions, and the Worker rejects citations to sources it did not retrieve. Conversations stay in
the visitor's browser tab.

## Cloudflare resources (already created)

| Resource         | Name                                         | Binding                                      |
| ---------------- | -------------------------------------------- | -------------------------------------------- |
| Vectorize index  | `agent-knowledge` (1,024 dimensions, cosine) | `VECTOR_INDEX`                               |
| AI Gateway       | `my-agent`                                   | `AI_GATEWAY_ID` (used with `AI`)             |
| Turnstile widget | `agent_turnstile`                            | `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` |

The index dimensions must match the embedding model, `@cf/baai/bge-m3`. To recreate it:

```sh
pnpm exec wrangler vectorize create agent-knowledge --dimensions=1024 --metric=cosine
```

## Agent interfaces

Validated answers carry A2UI 1.0 surface, data-model and component messages. The official React
renderer displays them; follow-up buttons send a validated A2UI action through the same protected
chat endpoint. This app currently accepts a bounded catalog of text, row, column, card and
follow-up button components. Invalid or unsupported model-generated layouts fall back to a safe
surface. Other catalog components, arbitrary actions and general A2UI interoperability are not
implemented. The State panel shows the messages for the selected answer.

The gateway is configured in the dashboard: 100 requests per hour on a sliding window, with logs
and caching off. Answer and embedding calls both go through it; the quota counts each call,
so one question can consume multiple requests, especially when rebuilding in-memory vectors. The rate limiter
needs no resource; it is defined under `ratelimits` in `wrangler.jsonc`.

## Local development

From `apps/agent`:

```sh
cp .env.example .env
pnpm dev                         # http://localhost:3002
```

`.env` uses Cloudflare's published Turnstile test keys. They always pass and work on any
hostname, so the chat works locally without the production widget. Local requests skip the AI
Gateway so testing does not use its hourly limit; set `AI_GATEWAY_ID=my-agent` to test it.

Workers AI and Vectorize have no local simulation, so `pnpm dev` uses the real services through
your Wrangler login and counts against the account's daily Workers AI allowance. If the index is
missing or unreachable, the Worker searches the same sources in memory instead. Reading the
resume needs `pdftotext` (Poppler).

## Approved sources

`pnpm ingest`, which `pnpm dev`, `pnpm build` and the tests run first, extracts the resume
sections from `apps/portfolio/public/Ryan Lau_Resume.pdf` and reads the workspace overview, the
local development section of `apps/SETUP.md`, the Diary overview, and the Portfolio guestbook
safeguards into `src/documents.generated.json`. Agent also reads Diary revisions explicitly
approved for Agent access. To change the static sources, edit `scripts/ingest.mjs`.

After the sources change, rebuild the index:

```sh
pnpm index --dry-run   # show what would change
pnpm index             # embed changed sources, delete removed ones, then verify
```

Every vector records the version of the sources it was built from. Until the index matches the
deployed sources, the Worker searches in memory, so answers stay correct.

## Production

The Turnstile site key is public, under `vars` in `wrangler.jsonc`. Set the secret key as a
Worker secret:

```sh
pnpm exec wrangler secret put TURNSTILE_SECRET_KEY
```

Without it, the chat refuses every question. After you rotate the key in Turnstile, the old and
new keys both work for two hours, so set the new one on the Worker within that time.

The Agent entry in the pipeline's consumer matrix builds and deploys the Worker when its deployment
plan reports changes. The shared action syncs the index before recording a successful deployment.
`./deploy.sh` also deploys the Worker before syncing the index. The pipeline uses **Vectorize Edit**
and **Workers AI Read** and **Edit** for that step, in addition to its deployment permissions.
The Worker serves `agent.ryanlau1220.dev` with `workers_dev` disabled.

## Safeguards included

- Turnstile server-side validation of a single-use token for every question. Real tokens must
  come from this site's chat widget: the action and hostname are checked.
- Same-origin requests only.
- 10 requests per minute per network address, with IPv6 grouped by /64. The limit is approximate
  and applies separately in each Cloudflare location.
- At most 100 gateway model requests per hour across all visitors, including embedding calls.
- Requests are limited to 10 messages, 2,000 characters per message and 16,000 bytes in total.
  Model output is limited to 1,000 tokens, including interface metadata.
- Answers may cite only sources that were retrieved for the question.
- Model calls stop when the visitor disconnects.
- Chat requests are refused if the rate limiter or the Turnstile secret is missing.
- Errors are logged without visitor text. Invocation logs and AI Gateway logs are off.
- Security headers on the app, including a content security policy that allows only this site
  and Turnstile.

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
