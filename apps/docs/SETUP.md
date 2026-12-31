# Documentation setup

Documentation is a Starlight site on Cloudflare Workers at [docs.ryanlau1220.dev](https://docs.ryanlau1220.dev/). The Worker serves static pages and sanitized benchmark summaries.

## Local development

After installing workspace dependencies, run these from `apps/docs`:

```sh
pnpm dev                 # http://localhost:3003
pnpm test
```

The Docs dev server and build both generate `public/openapi.json` from `apps/packages/api`. Run `pnpm api:generate` from `apps/docs` to refresh the spec after changing a contract during an active dev session. CI builds the spec and attaches it to validation runs that affect Docs.

## Manual deployment

From `apps/docs`, use the deployment script with a Wrangler login for the production account:

```sh
./deploy.sh --dry-run
./deploy.sh
./deploy.sh --verify
```

Use `--verify` to recheck the live site after DNS propagation.

## Benchmark history

For a new Cloudflare account, create the private benchmark bucket from `apps/`:

```sh
pnpm --filter diary-app exec wrangler r2 bucket create docs-benchmarks --config ../docs/wrangler.jsonc
```

Set the GitHub repository variable `BENCHMARK_PUBLICATION_ENABLED` to `true` when ready to publish. The repository's `CLOUDFLARE_API_TOKEN` needs R2 write access. The workflow retains full run records in the private bucket and publishes sanitized summaries from a separate prefix. Docs can serve new results without a redeploy.

After the next owner push that runs the retrieval benchmark or the weekly scheduled run, confirm the **Publish benchmark history** job succeeded. Check that the public endpoint lists the expected run ID and commit.
