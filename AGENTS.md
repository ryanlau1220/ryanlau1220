# Working in this repository

The pnpm workspace starts in [`apps/`](apps/pnpm-workspace.yaml). Start with the [workspace map](apps/WORKSPACE.md) and [setup guide](apps/SETUP.md) for app setup, pinned tools, and validation commands. The root README is the GitHub profile.

| If you are changing | Start here |
| --- | --- |
| Diary drafts, publishing, or revocation | [Diary architecture](apps/docs/src/content/docs/architecture/overview.mdx), [publication service](apps/diary/src/server/publication.ts), [sync](apps/diary/src/server/knowledge-sync.ts), [Workers integration tests](apps/diary/tests/knowledge.integration.mjs) |
| Portfolio content or skills relationships | [Shared catalogue](apps/packages/portfolio-catalog/index.ts), [relationships](apps/packages/portfolio-catalog/relationships.ts), [Portfolio route](apps/portfolio/src/routes/index.tsx) |
| Agent answers, citations, or retrieval | [Worker](apps/agent/src/worker.ts), [retrieval](apps/agent/src/knowledge/retrieval.ts), [approved corpus inputs](apps/agent/scripts/ingest.mjs), [evaluation guide](apps/agent/SETUP.md#evaluation) |
| API reference or benchmark history | [Contract exports](apps/packages/api/package.json), [OpenAPI generator](apps/docs/scripts/openapi.mjs), [benchmark publication](apps/docs/SETUP.md#benchmark-history) |
| Browser tests or CI | [Local verification commands](apps/SETUP.md#local-verification), [CI workflow](.github/workflows/pipeline.yml), Playwright configs for [Diary](apps/diary/playwright.config.ts), [Portfolio](apps/portfolio/playwright.config.ts), and [Agent](apps/agent/playwright.config.ts) |

`apps/tmp/TODO.md` is an ignored planning brief. If present, read it for the original goals and verify implementation status against the tracked files above. Update the owning setup or architecture page when behavior changes.
