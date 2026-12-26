---

title: Architecture investigation
description: Current implementation, technology choices, operating constraints, and rollout.
---

## Code and ownership

| Area          | Current implementation                                                                                                                                                                                      | Decision                                                                                                                                                                 |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Diary drafts  | Better Auth verifies the configured GitHub owner. D1 and Drizzle store typed notes, narrative fields, photos, and approved revision snapshots. R2 keeps photo objects private.                              | Retain the visual Diary and reuse its write and upload flow. Use one record model with a type and a narrative body.                                                      |
| Publication   | An approval selects Diary, Portfolio, and Agent independently. Version checks prevent approving a draft changed in another session. The active approval and pending synchronization are written atomically. | Keep all authorization in Diary. Publish a new version only after owner review. Permit independent revocation without opening the draft.                                 |
| Portfolio     | The static registry owns profile, projects, skill relationships, imagery, timelines, and credentials. Its server also renders up to six runtime notes approved for Portfolio.                               | Keep carousel order, pinned entries, project assets, and guestbook behavior in Portfolio. Move only fields needed for curated views when comparable Diary records exist. |
| Agent         | Native Workers AI serves the approved static corpus and Agent-approved Diary revisions. It uses bounded retrieval, versioned citations, Turnstile, rate limits, cancellation, AG-UI, and A2UI.              | Keep the retrieval and authorization boundaries independent of orchestration.                                                                                            |
| Documentation | Astro Starlight generates static pages. The Docs Worker serves sanitized benchmark history from private R2.                                                                                                 | Keep documentation and benchmark publication independent of app deployment.                                                                                              |

The entry model spans memories, learning notes, projects, experiences, events, credentials, achievements, resources, and profile notes. Relationships currently use linked sources and the existing Portfolio registry. Introduce structured joins when repeated real questions justify them. Store artwork, featured ordering, visual filters, and page layout in the consumer applications.

## Knowledge representation and recovery

The database-first design uses D1 for concurrency, owner controls, and current policy. A document-first design offers direct file editing and portability, but would require a separate transactional publication policy. A hybrid that permits editing both copies would introduce conflicting authorities. OKF 0.3 is a generated export and can be regenerated from approved D1 snapshots. The serializer writes typed concepts and a public Diary index. Public artifacts require the public Diary flag.

1. Approval captures the saved draft and its media references. The same transaction updates the durable outbox.
2. The request schedules one background projection. The five-minute Cron Trigger also retries incomplete work and detects missing projections. Each retry is guarded by the exact revision.
3. Portfolio and Agent use separate Worker RPC entrypoints. Each query joins its projection to the current approval. Agent rechecks all retrieved Diary sources before releasing its answer. The versioned citation endpoint rechecks the requested revision independently.
4. Agent-only embedding jobs run separately. Vectorize IDs carry the entry UUID and revision, with no stored source text. D1 validates every matched revision before it becomes evidence. A content digest allows reuse when an approved passage is unchanged.
5. A removed R2 photo remains available while the approved public Diary snapshot still references it. An atomic cleanup record keeps failed deletions retryable. The read authorization check applies before R2 access.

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

Keep entry lookup, authorization, and evidence retrieval in reusable typed services. The isolated Pi proof uses a focused evidence skill. The local MCP adapter already exposes two read-only Diary tools through the same authorization boundary. Hosted access and browser-local inference require separate adoption decisions. [Local MCP](/architecture/knowledge-mcp/) · [Browser inference](/architecture/browser-inference/)

Sources: [Pi Agent Core](https://github.com/earendil-works/pi/tree/main/packages/agent), [Cloudflare PiHarness](https://developers.cloudflare.com/agents/harnesses/pi/), [Agent Skills](https://agentskills.io/), [MCP](https://modelcontextprotocol.io/), [AG-UI events](https://docs.ag-ui.com/concepts/events), [A2UI](https://a2ui.org/).

## Deployment and rollback

Bootstrap the Diary semantic index and benchmark bucket before enabling their production bindings. Deploy Diary before the consumer Workers when introducing the RPC entrypoints. Existing Diary rows remain drafts until the owner approves them. The Portfolio registry continues to render when the Diary binding is unavailable.

D1 schema migrations are additive. Preserve them when rolling back code. Roll back only to a Diary build that enforces private drafts once private content exists. A stale projection can be repaired by the outbox, scheduled reconciliation, or the owner's retry action. Rebuild search state from currently approved records if derived data is lost.

The deployment workflow compares each app against its own last successful release marker. Worker versions carry the source commit. The local Git scenario covers an earlier merge-only dependency change. Production release markers confirm that a Diary-only release kept the other three Workers at their previous commits. The recovery procedure is documented for use if a rollout fails. [Rollout evidence and recovery](/architecture/first-release/)

## Adoption sequence

1. Use the normal owner flow for initial knowledge. Verify each destination and source citation before publishing real notes.
2. Compare Portfolio’s first curated entries with registry content. Migrate reviewed, useful fields when they can drive the corresponding runtime view.
3. Collect equivalent native and experimental Agent evaluations. Test answerability, citation support, refusal, cancellation, and permission changes before selecting orchestration.
4. Expand publication, OCR, and frontend performance datasets. Publish measured results with sample sizes and keep synthetic and production workloads distinguishable.
5. Evaluate external MCP access, extended relationship retrieval, and browser-local inference against actual usage.
