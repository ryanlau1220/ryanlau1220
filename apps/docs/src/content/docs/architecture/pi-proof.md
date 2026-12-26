---

title: Pi proof of concept
description: Local Worker compatibility and measured comparison with native orchestration.
---

The isolated proof currently pins Pi Agent Core 1.10.0 and the Cloudflare Agents SDK 0.37.1. It uses the Workers AI binding with the same Gemma 4 model as the native path. Its only tool reads an approved public fixture. The tool validates the query and output, and the harness limits each request to one lookup and two model calls. Focused evidence instructions are bundled as a fixed skill. No filesystem, visitor persistence, or arbitrary execution capability is included.

The Worker streams AG-UI lifecycle and tool events. It releases an answer state only after checking its citation and validating its A2UI representation. Each run uses fresh Agent state. The historical live comparison used SDK 0.36.0 and exercised two answerable fixtures on a local Worker with remote Workers AI.

| Fixture     | Native validated answer | Pi validated answer | Native model calls | Pi model calls |
| ----------- | ----------------------: | ------------------: | -----------------: | -------------: |
| Diary stack |                  1.85 s |              9.72 s |                  1 |              2 |
| Portfolio   |                  1.41 s |              6.28 s |                  1 |              2 |

Both engines produced a valid source ID and A2UI message set on both questions. The native Portfolio answer identified `ryanlau1220.dev` and missed the fixture's literal `Portfolio` check. The measurement script preserves that failed check. The Pi upload dry run reported an approximately 540 KiB compressed Worker bundle. Pi's first internal answer text arrived after 8.63 and 5.82 seconds respectively. The public Agent continues to show answers after validation.

Retain native orchestration for the public Agent. The fixtures established Workers compatibility and tool execution, while the extra model turn made the tested requests slower. The sample is too small for latency percentiles or accuracy claims. Worker CPU and memory under live concurrency, provider failure recovery, cancellation propagation, and a broad matched dataset still need evaluation before an adoption decision changes.

The offline Worker test uses a simulated provider to verify timeouts reach the provider binding, the client can disconnect, and a subsequent run completes with valid tool events, citations, and A2UI. Run `pnpm --filter agent-pi-poc poc:test`. The fixture test does not establish that a live provider stops work immediately on a client disconnect.

From `apps/`, run `pnpm --filter agent-pi-poc poc:bundle` and `pnpm --filter agent-pi-poc poc:dev` in separate terminals, then use `pnpm --filter agent-pi-poc poc:measure`. The local proof issues a bounded set of live model requests and requires a Wrangler session with Workers AI access.

References: [Pi Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent), [Cloudflare Agents SDK Pi integration](https://github.com/cloudflare/agents/blob/main/docs/agents/harnesses/pi.md).
