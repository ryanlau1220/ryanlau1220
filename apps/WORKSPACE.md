# Workspace

This workspace contains the applications under `apps/` and shared packages under `packages/` when they are needed.

Use Node.js 24, as pinned in `.node-version`, and pnpm 10.32.1. From the repository root:

```sh
cd apps
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm test
```

Portfolio, Diary, Agent, and Documentation keep their own Wrangler configurations. The apps validate together in CI. A push to `main` by the repository owner checks each app against its own last successful deployment and releases affected apps. Dependabot auto-merges leave deployment to the next owner run. A manual workflow run on `main` redeploys every app.

CI records the successful commit in a per-app artifact and adds the SHA to the Cloudflare Worker version metadata. When a marker is unavailable, CI deploys the app once to establish a baseline. Diary deploys before Portfolio and Agent because both consume its service bindings. Content approval in Diary updates those consumers at runtime.

Before the first Diary release with semantic indexing, create a separate 1,024-dimension cosine index for the Diary corpus:

```sh
pnpm --filter diary-app exec wrangler vectorize create diary-knowledge --dimensions 1024 --metric cosine
```

Local Diary development leaves the Vectorize binding off by default. Set `DIARY_DEV_VECTOR_INDEX` to a separate test index to try semantic indexing with your Wrangler account. The Agent's existing static corpus remains in `agent-knowledge`.

## Dependency release-age window

`pnpm-workspace.yaml` sets `minimumReleaseAge: 10080`, so pnpm will not resolve a package version published in the last 7 days. This mirrors the 7-day cooldown in `.github/dependabot.yml`; Dependabot enforces its cooldown strictly, so a lockfile containing anything younger makes its npm updates fail. If `pnpm add` or `pnpm update` reports that no mature version matches, wait for the release to age, or add the package to `minimumReleaseAgeExclude` when you need it immediately (for example a security fix).

## Benchmark history

CI evaluates the versioned Agent keyword dataset and retains aggregate reports as workflow artifacts. To enable publishing those summaries without a Docs redeploy, create the private `ryanlau-benchmarks` R2 bucket and set the repository variable `BENCHMARK_PUBLICATION_ENABLED` to `true`. Use the production environment’s Cloudflare token with R2 write access.

```sh
pnpm --filter diary-app exec wrangler r2 bucket create ryanlau-benchmarks
```

The Docs Worker exposes validated summaries from the public-report prefix. The run archive remains in the private bucket. A failed evaluation retains its run metadata and appears in the history table.

The weekly benchmark run evaluates the offline dataset. Set `RUN_CLOUD_BENCHMARKS=true` and configure the repository secrets `BENCHMARK_CLOUDFLARE_API_TOKEN` and `BENCHMARK_CLOUDFLARE_ACCOUNT_ID` to also evaluate live read-only Workers AI and Vectorize paths. The live checks consume the account's inference and query quotas.

Shared tooling lives in `tools/`. Git and Biome ignore generated reports under `tools/results/`. After building the workspace, run `bash tools/lighthouse.sh` on Linux with Playwright Chromium installed. It measures Portfolio, Diary, and Documentation with isolated local Workers and writes reports to `tools/results/lighthouse/`.
