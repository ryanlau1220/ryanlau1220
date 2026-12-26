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

## Local verification

Run these from `apps/` after installing dependencies. The browser suites use separate fixture servers.

| Check                                    | Command                                                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Diary, Portfolio, or Agent browser tests | `pnpm --filter diary-app test:e2e`, `pnpm --filter portfolio-app test:e2e`, or `pnpm --filter personal-agent test:e2e` |
| Cross-app publication and revocation     | `pnpm build` then `pnpm --filter diary-app test:knowledge`                                                             |
| Pipeline scripts                         | `node --test ../.github/scripts/*.test.mjs`                                                                            |

## Workspace tooling

Turbo caches `typecheck`, `test` and `build` results locally. [Agent's Turbo config](agent/turbo.json)
includes the approved corpus inputs outside the Agent package, so editing those files reruns these tasks.

From `apps/`, build the workspace with `pnpm run check`, then run Lighthouse on Linux with Playwright Chromium installed:

```sh
bash tools/lighthouse.sh
```

Generated reports go to `tools/results/`, which Git and Biome ignore. The weekly workflow retains its reports as artifacts.

The weekly workflow evaluates keyword retrieval offline. To also run its live read-only Workers AI and Vectorize checks, set `RUN_CLOUD_BENCHMARKS=true` and configure the repository secrets `BENCHMARK_CLOUDFLARE_API_TOKEN` and `BENCHMARK_CLOUDFLARE_ACCOUNT_ID`. The live checks use the account's inference and query quotas. See the [Documentation setup](docs/SETUP.md) for publishing sanitized benchmark history.

## Verify selective production deployment

The release planner checks each Worker's last successful marker before starting its deploy job.
GitHub records releases in the matching `portfolio`, `diary`, `agent`, or `docs` environment.
The Portfolio environment is the pinned production shortcut. The earlier `production`
environment retains its historical records.

After a dependency-only merge, check that its run produced no `deployed-*` artifacts. Use the next owner push to `main` for this check. A manual workflow dispatch forces every app to deploy.

For that owner run, compare each app's deployment plan in the job log with its most recent `deployed-*` marker. An affected app should record the owner commit. An unaffected app should retain its previous marker. To download the successful deployment markers for the owner run, run this from the repository root with its GitHub Actions run ID:

```sh
gh run download RUN_ID --pattern 'deployed-*' --dir apps/tools/results/deployment-markers/RUN_ID
```
