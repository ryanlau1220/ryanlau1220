# Workspace setup

## Local development

From the repository root, enter `apps/`. Use the versions in [`.node-version`](.node-version) and [`package.json`](package.json). The Agent build requires Poppler's `pdftotext`.

```sh
cd apps
pnpm install --frozen-lockfile
pnpm dev
pnpm check
```

Cloudflare commands use the workspace `cf` dependency. For remote work, run `pnpm --filter diary-app exec cf auth login` or set `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. The Agent indexing and evaluation proxies and the Diary photo evaluation still use Wrangler APIs; a shared API token works for both CLIs, while their interactive logins are separate. Diary seeding also uses Wrangler for R2 upload cache metadata, which `cf r2 objects put` does not expose.

See the individual setup guides for [Portfolio](portfolio/SETUP.md), [Diary](diary/SETUP.md), [Agent](agent/SETUP.md), and [Documentation](docs/SETUP.md).

## Dependency updates

If pnpm blocks a release, check [the workspace release-age setting](pnpm-workspace.yaml). For an urgent fix, review the package before adding a targeted `minimumReleaseAgeExclude` entry.

## Local verification

Run these from `apps/` after installing dependencies. The browser suites use separate fixture servers.
Install their browsers and system libraries with `pnpm --filter docs-app exec playwright install --with-deps chromium webkit`.

| Check                                    | Command                                                                                                                |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Diary, Portfolio, or Agent browser tests | `pnpm --filter diary-app test:e2e`, `pnpm --filter portfolio-app test:e2e`, or `pnpm --filter personal-agent test:e2e` |
| Cross-app publication and revocation     | `pnpm build` then `pnpm --filter diary-app test:knowledge`                                                             |
| Pipeline scripts                         | `node --test ../.github/scripts/*.test.mjs`                                                                            |
| Docs browser tests                       | `pnpm --filter docs-app test:e2e`                                                                                      |
| Unit coverage                            | `pnpm --filter <app> test:coverage` (Agent, Diary, Portfolio, or MCP)                                                  |
| Read-only production smoke               | `pnpm smoke:production`                                                                                                |

## Workspace tooling

From `apps/`, build the workspace with `pnpm run check`, then run Lighthouse on Linux with Playwright Chromium installed:

```sh
bash tools/lighthouse.sh
```

Generated reports go to `tools/results/`.

Visual baselines run in the pinned Playwright container. Build the app and container, then replace
`docs` below with `portfolio` or `agent` as needed:

```sh
docker build -f apps/tools/visual.Dockerfile -t workspace-visual apps
docker run --rm --user "$(id -u):$(id -g)" -e HOME=/tmp -e CI=1 -e VISUAL=1 \
  -v "$PWD:/workspace" -w /workspace/apps/docs workspace-visual \
  pnpm exec playwright test visual.spec.ts --project chromium
```

Use `--update-snapshots` only after reviewing changes.
The weekly coverage summaries measure unit tests, not browser or integration coverage, and have no threshold.

The weekly workflow evaluates keyword retrieval offline. To also run its live read-only Workers AI and Vectorize checks, set `RUN_CLOUD_BENCHMARKS=true` and configure the repository secrets `BENCHMARK_CLOUDFLARE_API_TOKEN` and `BENCHMARK_CLOUDFLARE_ACCOUNT_ID`. The live checks use the account's inference and query quotas. See the [Documentation setup](docs/SETUP.md) for publishing sanitized benchmark history.

## Verify selective production deployment

The [release workflow](../.github/workflows/deploy-apps.yml) records successful deployment markers. After a non-owner dependency merge, check the next owner push to `main` to see which apps release accumulated changes. Use an owner push for this check because a manual dispatch forces every app to deploy.

For that owner run, compare each app's deployment plan in the job log with its most recent `deployed-*` marker. An affected app should record the owner commit. An unaffected app should retain its previous marker. To download the successful deployment markers for the owner run, run this from the repository root with its GitHub Actions run ID:

```sh
gh run download RUN_ID --pattern 'deployed-*' --dir apps/tools/results/deployment-markers/RUN_ID
```
