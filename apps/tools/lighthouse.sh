#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
apps_dir=$PWD

lab_dir=$(mktemp -d)
servers=()
cleanup() {
  for pid in "${servers[@]}"; do
    kill -- "-$pid" 2>/dev/null || true
  done
  rm -rf -- "$lab_dir"
}
trap cleanup EXIT

serve() {
  local name=$1 port=$2
  (
    cd diary
    exec setsid node tests/serve.mjs "$name" "$port"
  ) >"$lab_dir/$name.log" 2>&1 &
  local pid=$!
  servers+=("$pid")

  for ((attempt=0; attempt<90; attempt++)); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if curl -fs --max-time 1 "http://127.0.0.1:$port/" -o /dev/null; then return; fi
    sleep 1
  done
  cat "$lab_dir/$name.log" >&2
  return 1
}

serve portfolio 3310
serve docs 3313
serve diary 3311

export CHROME_PATH="${CHROME_PATH:-$(pnpm --filter portfolio-app exec node -p "require('@playwright/test').chromium.executablePath()")}"
cd "$lab_dir"
config="$apps_dir/tools/lighthouserc.cjs"
output="$apps_dir/tools/results/lighthouse"
if ! pnpm dlx @lhci/cli@0.18.0 collect --config="$config" "$@"; then
  mkdir -p "$output"
  if [[ -d .lighthouseci ]]; then cp .lighthouseci/lhr-* "$output/" 2>/dev/null || true; fi
  exit 1
fi
pnpm dlx @lhci/cli@0.18.0 upload --config="$config" --outputDir="$output"
pnpm dlx @lhci/cli@0.18.0 assert --config="$config"
