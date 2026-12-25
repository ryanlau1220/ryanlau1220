# Workspace setup

## Local development

From the repository root, enter `apps/`. Use the Node version in `apps/.node-version` (currently Node 24) and the pnpm version in `apps/package.json` (currently 10.32.1). The Agent build requires Poppler's `pdftotext`.

```sh
cd apps
pnpm install --frozen-lockfile
pnpm dev
pnpm check
pnpm test
```

See the individual setup guides for [Portfolio](portfolio/SETUP.md), [Diary](diary/SETUP.md), [Agent](agent/SETUP.md), and [Documentation](docs/SETUP.md).

## Dependency updates

The workspace's seven-day minimum release age matches the Dependabot cooldown for routine updates. If pnpm cannot find a mature version, wait for the release to age. For an urgent update such as a security fix, review the package before adding a targeted `minimumReleaseAgeExclude` entry in `pnpm-workspace.yaml`.

## Workspace tooling

From `apps/`, build the workspace with `pnpm run check`, then run Lighthouse on Linux with Playwright Chromium installed:

```sh
bash tools/lighthouse.sh
```

Generated reports go to `tools/results/`, which Git and Biome ignore. The weekly workflow retains its reports as artifacts.

The weekly workflow evaluates keyword retrieval offline. To also run its live read-only Workers AI and Vectorize checks, set `RUN_CLOUD_BENCHMARKS=true` and configure the repository secrets `BENCHMARK_CLOUDFLARE_API_TOKEN` and `BENCHMARK_CLOUDFLARE_ACCOUNT_ID`. The live checks use the account's inference and query quotas. See the [Documentation setup](docs/SETUP.md) for publishing sanitized benchmark history.
