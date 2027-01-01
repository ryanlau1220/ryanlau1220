#!/usr/bin/env bash

# Manual production fallback. GitHub Actions is the primary deployment path.
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$script_dir"

echo "🏗️ Building production client & server assets..."
pnpm run build

echo "🚀 Deploying to Cloudflare Workers..."
pnpm exec cf deploy --prebuilt --no-provision

# After the deploy, so an index problem never blocks a release: until the index matches the
# deployed sources, the Worker searches them in memory. Nothing is written when it already matches.
echo "🧮 Syncing the Vectorize index with the approved sources..."
pnpm run index
