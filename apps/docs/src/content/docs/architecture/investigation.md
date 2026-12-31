---

title: Architecture investigation
description: Current implementation, technology choices, operating constraints, and rollout.
---

## Code and ownership

The [system architecture](/architecture/overview/) describes the current application boundaries. Extend the existing Diary editor and record model before adding new ones. Introduce structured joins when recurring questions justify them. Portfolio owns featured ordering, artwork and layout. Keep Docs releases independent of benchmark publication.

## Knowledge representation and recovery

The database-first design uses D1 for concurrency, owner controls, and current policy. A document-first design offers direct file editing and portability, but would require a separate transactional publication policy. A hybrid that permits editing both copies would introduce conflicting authorities. OKF 0.3 is a generated export and can be regenerated from approved D1 snapshots. Diary generates typed concepts and an index for public Diary approvals.

The outbox lets Diary repair derived projections from approved D1 snapshots. Vector jobs store no source text and can reuse an embedding when its source passage is unchanged. See the [publication boundary](/architecture/overview/#publication-boundary) for consumer access and revision checks.

Cloudflare Queues could add durable asynchronous wakeups and delivery telemetry when backlog requires independent workers. The D1 outbox already records pending intent and the current schedule repairs failures for the initial workload. Keep the queue out of the initial deployment unless publication measurements show the need.

Sources: [OKF 0.3 specification](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md), [D1 transactions](https://developers.cloudflare.com/d1/worker-api/d1-database/), [Workers RPC](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/rpc/), [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/), [Vectorize API](https://developers.cloudflare.com/vectorize/reference/client-api/).

## Orchestration options

| Option                              | Advantages                                                                                 | Cost or constraint                                                           | Decision                                                  |
| ----------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| Native Workers AI                   | Existing admission checks, one primary inference request, simple streaming, known baseline | Explicit workflow logic for each task                                        | Retain for the public Agent                               |
| Vercel AI SDK                       | Provider adapters and standardized streaming utilities                                     | Requires revalidating model behavior, Workers bundling, and evidence gates   | Evaluate if the native model adapter becomes a bottleneck |
| Pi AI with custom orchestration     | Compatible provider interface without persistent state                                     | Model translation still needs a compatibility test                           | Evaluate with the same source, model, and workload        |
| Pi Agent Core                       | Typed tool execution and observable lifecycle                                              | Additional inference turns and bundle size                                   | Isolated Workers proof of concept                         |
| Pi Durable and Cloudflare PiHarness | Recovery and persistent execution                                                          | Durable state and migration work exceed the current public interaction needs | Postpone                                                  |
| Mastra and Google ADK               | Broader platform workflows and integrations                                                | Larger runtime and architectural surface for a read-only Agent               | Defer until a requirement needs their features            |

Keep entry lookup, authorization, and evidence retrieval in reusable typed services. Hosted access and browser-local inference require separate adoption decisions. [Local MCP](/architecture/knowledge-mcp/) · [Browser inference](/architecture/browser-inference/)

Sources: [Pi Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent), [Cloudflare PiHarness](https://developers.cloudflare.com/agents/harnesses/pi/), [MCP](https://modelcontextprotocol.io/), [AG-UI events](https://docs.ag-ui.com/concepts/events), [A2UI](https://a2ui.org/).

## Deployment and rollback

Bootstrap the Diary semantic index and benchmark bucket before enabling their production bindings. Deploy Diary before the consumer Workers when introducing the RPC entrypoints. The rollout preserved the public Diary-only placeholder. Other legacy rows require owner approval. The Portfolio registry continues to render when the Diary binding is unavailable.

D1 schema migrations are additive. Preserve them when rolling back code. Roll back only to a Diary build that enforces private drafts once private content exists. A stale projection can be repaired by the outbox, scheduled reconciliation, or the owner's retry action. Rebuild search state from currently approved records if derived data is lost.

See the [rollout evidence and recovery procedure](/architecture/first-release/) for release markers and verification.

## Adoption sequence

1. Use the normal owner flow for initial knowledge. Verify each destination and source citation before publishing real notes.
2. Compare Portfolio’s first curated entries with registry content. Migrate reviewed, useful fields when they can drive the corresponding runtime view.
3. Collect equivalent native and experimental Agent evaluations. Test answerability, citation support, refusal, cancellation, and permission changes before selecting orchestration.
4. Expand publication, OCR, and frontend performance datasets. Publish measured results with sample sizes and keep synthetic and production workloads distinguishable.
5. Evaluate external MCP access, extended relationship retrieval, and browser-local inference against actual usage.
