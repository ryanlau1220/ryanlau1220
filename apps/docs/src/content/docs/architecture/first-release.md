---

title: First publication rollout
description: Prepare the Cloudflare release, verify each public boundary, and recover from a failed rollout.
---

## Preflight

Run the workspace check and built-Worker integration suite from `apps/`. Use a synthetic draft with distinct text for the private and approved revisions. Exercise public Diary, Portfolio, and Agent approval independently, then replace a revision and revoke one destination. Verify the unaffected readers still receive the approved revision. Compare existing Portfolio order, projects, and guestbook behavior before considering any registry migration.

Confirm the production Cloudflare account has the Diary D1 database, the private photo bucket, the `diary-knowledge` cosine index with 1,024 dimensions, and the private `ryanlau-benchmarks` bucket. Confirm the named Worker service bindings point to this account. Enable `BENCHMARK_PUBLICATION_ENABLED` only after verifying the benchmark token and bucket. Record the deployed SHA and Worker version for each app before the rollout. [Workspace setup](https://github.com/ryanlau1220/ryanlau1220/blob/main/apps/WORKSPACE.md)

## Order and checks

1. Release Diary and retain the additive D1 migrations. Confirm the current Worker starts and anonymous requests cannot read drafts, private media, or unapproved OKF documents.
2. Release Portfolio and Agent against Diary’s read-only bindings. Confirm Portfolio still renders its catalogue and guestbook. Verify an Agent request and its citation resolve only the latest Agent-approved revision.
3. Release Documentation. Verify the architecture pages and OpenAPI document. Check that the benchmark endpoint lists only sanitized runs, including failures when present. Record the workflow run and deployed SHA for each successful app.
4. Approve the first real notes through Diary. For each note, choose its destinations individually. Observe the updated consumers with a fresh unauthenticated request. Revoke a designated test publication and verify its old URLs fail immediately.
5. Run the deployment comparison on an owner release that follows a dependency-only merge. Compare actual deploy markers for the affected and unaffected apps. Measure publication latency through each authorized path before judging the 30-second target.

Keep the MCP Worker local during this release. It shares Agent's access scope and requires a separate access model and approval before any public route is added.

## Recovery

Revoke the affected publication in Diary first if there is a content or permission issue. When a derived projection is stale, use the owner's retry control and check the active revision before issuing another publish. If Worker code must roll back, preserve additive migrations and choose a Diary version that enforces the draft and approval boundary. Keep the corresponding RPC entrypoints available for Portfolio and Agent. If the Agent index update fails, its last successful release marker remains at the previous release and the next owner run retries synchronization. Verify the actual deployed version and approved sources after recovery.
