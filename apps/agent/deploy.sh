#!/usr/bin/env bash

# Manual production deployment. A GitHub Actions job will become the primary path later.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir"

echo "🏗️ Building production client & server assets..."
pnpm run build

# Like the D1 migrations in the other apps, this brings remote data in line with the code.
# It writes nothing when the index already matches the approved sources.
echo "🧮 Syncing the Vectorize index with the approved sources..."
pnpm run index

echo "🚀 Deploying to Cloudflare Workers..."
pnpm exec wrangler deploy
