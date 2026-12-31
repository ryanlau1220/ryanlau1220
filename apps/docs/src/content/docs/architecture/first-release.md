---

title: First publication rollout
description: Prepare the Cloudflare release, verify each public boundary, and recover from a failed rollout.
---

## Verified release

The first successful owner release recorded commit `296817d4` for Diary, Portfolio, Agent, and Documentation. The Diary placeholder still served its original photo and appeared in RSS. Its Diary-only revision returned 404 through the Agent citation route. The live benchmark endpoint returned an empty history with publication disabled. [Deployment workflow and artifacts](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51732849595)

On December 25, 2026 at 08:05 UTC, five sequential GET requests per route returned HTTP 200 from one development network. Median time to first byte was 291 ms for Portfolio, 291 ms for the Diary placeholder, 246 ms for the Agent home page, and 253 ms for Documentation. This snapshot measures HTTP delivery and excludes Agent inference.

Portfolio's field p75 for the 28 days ending December 25 at 08:00 UTC was 2.44 s for LCP, 56 ms for INP, and 0.002 for CLS. Cloudflare Web Analytics reported 30 valid LCP and CLS observations and 10 valid INP observations. This small window spans earlier releases. Documentation had no field samples. Use a release-specific window before evaluating Web Vitals or availability for this deployment. [Cloudflare Web Analytics measurement](https://developers.cloudflare.com/web-analytics/data-metrics/core-web-vitals/)

The Playwright and Scalar dependency merges at `23ec0075` and `837cfde5` produced no production deployment runs. The next owner release recorded all four apps at `318b97a1`. In a later Diary-only release, the planner deployed Diary at `e234c637` and produced only its deployment marker. Portfolio, Agent, and Documentation retained their markers at `9b388558`. The planner's integration test separately checks that an earlier merge-only dependency change remains eligible at the next owner deployment. [Release after dependency merges](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51805706642) · [Diary-only release](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51903430741)

The on-demand Cloudflare workflow passed against the deployed Workers. It checked the Diary index, Portfolio guestbook, Agent configuration, Docs OpenAPI, and the benchmark endpoint. The owner-authenticated publish, replace, and revoke check is a separate exercise with a temporary synthetic note. [Public smoke run](https://github.com/ryanlau1220/ryanlau1220/actions/runs/51920326791)

## Preflight

Run the workspace check and built-Worker integration suite from `apps/`. Use a synthetic draft with distinct text for the private and approved revisions. Exercise public Diary, Portfolio, and Agent approval independently, then replace a revision and revoke one destination. Verify the unaffected readers still receive the approved revision. Compare existing Portfolio order, projects, and guestbook behavior before considering any registry migration.

Confirm the production Cloudflare account has the Diary D1 database, the private photo bucket, the `diary-knowledge` cosine index with 1,024 dimensions, and the private `docs-benchmarks` bucket. Confirm the named Worker service bindings point to this account. Enable `BENCHMARK_PUBLICATION_ENABLED` only after verifying the benchmark token and bucket. Record the deployed SHA and Worker version for each app before the rollout. [Workspace setup](https://github.com/ryanlau1220/ryanlau1220/blob/main/apps/SETUP.md)

## Order and checks

Run the **Cloudflare smoke** workflow from `main` to check the live Workers. Choose a note approved across Diary, Portfolio, and Agent that appears among the six latest Portfolio notes. Supply its ID, slug, revision, and expected visibility to verify the public read paths. When testing a replacement, also pass the previous revision to verify the old citation returns 404. Run again with `revoked` after revoking the note. From a local checkout, `node .github/scripts/cloudflare-smoke.mjs` runs the same service checks.

1. Release Diary and retain the additive D1 migrations. Confirm the current Worker starts and anonymous requests cannot read drafts, private media, or unapproved OKF documents.
2. Release Portfolio and Agent against Diary’s read-only bindings. Confirm Portfolio still renders its catalogue and guestbook. Verify an Agent request and its citation resolve only the latest Agent-approved revision.
3. Release Documentation. Verify the architecture pages and OpenAPI document. Check that the benchmark endpoint lists only sanitized runs, including failures when present. Record the workflow run and deployed SHA for each successful app.
4. Approve the first real notes through Diary. For each note, choose its destinations individually. Observe the updated consumers with a fresh unauthenticated request. Revoke a designated test publication and verify its old URLs fail immediately.
5. Compare deploy markers for the affected and unaffected apps after owner releases. Measure publication latency through each authorized path before judging the 30-second target.

Keep the MCP Worker local during this release. It shares Agent's access scope and requires a separate access model and approval before any public route is added.

## Recovery

Revoke the affected publication in Diary first if there is a content or permission issue. When a derived projection is stale, use the owner's retry control and check the active revision before issuing another publish. If Worker code must roll back, preserve additive migrations and choose a Diary version that enforces the draft and approval boundary. Keep the corresponding RPC entrypoints available for Portfolio and Agent. If the Agent index update fails, its last successful release marker remains at the previous release and the next owner run retries synchronization. Verify the actual deployed version and approved sources after recovery.
