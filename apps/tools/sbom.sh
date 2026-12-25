#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p tools/results
env -u NODE_PATH pnpm dlx @cyclonedx/cdxgen@12.9.3 -t pnpm --no-install-deps \
  --spec-version 1.6 --project-name workspace-apps --output tools/results/workspace.cdx.json .
git rev-parse HEAD > tools/results/workspace-sbom-commit.txt
