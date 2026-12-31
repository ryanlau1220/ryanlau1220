# Workspace

This pnpm workspace contains [Portfolio](portfolio/SETUP.md), [Diary](diary/SETUP.md), [Agent](agent/SETUP.md), [Documentation](docs/SETUP.md), and a [local MCP Worker](docs/src/content/docs/architecture/knowledge-mcp.md). Shared code lives in `packages/` and workspace tools live in `tools/`.

The [GitHub Actions pipeline](../.github/workflows/pipeline.yml) builds and tests the workspace. Owner pushes to `main` deploy production apps with changes since their last successful release. Manual runs on `main` deploy all four production apps. Diary deploys before Portfolio and Agent when their releases depend on it.

See [SETUP.md](SETUP.md) for local development, dependency updates, and workspace tooling.
