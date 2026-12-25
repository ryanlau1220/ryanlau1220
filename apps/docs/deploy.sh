#!/usr/bin/env bash

# Manual deployment for the Documentation Worker.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir"

case "${1:-}" in
  ""|--dry-run|--verify) ;;
  *) echo "Usage: $0 [--dry-run|--verify]" >&2; exit 2 ;;
esac

wrangler() {
  pnpm --dir .. --filter diary-app exec wrangler "$@" --config ../docs/wrangler.jsonc
}

if [[ "${1:-}" != --verify ]]; then
  echo "Building Documentation assets..."
  ASTRO_TELEMETRY_DISABLED=1 pnpm run build

  if [[ "${1:-}" == --dry-run ]]; then
    wrangler deploy --dry-run
    exit
  fi

  echo "Checking the benchmark bucket..."
  wrangler r2 bucket info docs-benchmarks

  echo "Deploying Documentation to Cloudflare Workers..."
  wrangler deploy
  echo "If the custom domain is still propagating, rerun with --verify."
fi

echo "Checking the live Documentation site..."
site="https://docs.ryanlau1220.dev"
get() {
  curl --fail --silent --show-error --retry 6 --retry-all-errors \
    --retry-max-time 75 --connect-timeout 5 --max-time 10 "$site$1"
}

get / | grep -F "<title>Ryan's Documentation</title>" >/dev/null
get /favicon.svg | grep -F '<svg' >/dev/null
get /openapi.json | node -e '
  const spec = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  if (spec.info?.title !== "Personal Digital Ecosystem" || !spec.paths?.["/api/ag-ui"]?.post) {
    throw new Error("Unexpected Documentation OpenAPI response");
  }
'
get /api/benchmarks/agent-keyword-retrieval | node -e '
  const runs = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
  if (!Array.isArray(runs)) throw new Error("Expected a benchmark history array");
'
echo "Documentation is live at $site"
