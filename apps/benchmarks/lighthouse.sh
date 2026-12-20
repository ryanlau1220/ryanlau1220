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
  local name=$1 config=$2 port=$3
  shift 3
  (
    exec setsid pnpm --dir diary exec wrangler dev --config "$PWD/$config" --local --ip 127.0.0.1 \
      --port "$port" --inspector-port 0 --persist-to "$lab_dir/$name" --log-level warn "$@"
  ) >"$lab_dir/$name.log" 2>&1 &
  local pid=$!
  servers+=("$pid")

  for ((attempt=0; attempt<30; attempt++)); do
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    if curl -fs --max-time 1 "http://127.0.0.1:$port/" -o /dev/null; then return; fi
    sleep 1
  done
  cat "$lab_dir/$name.log" >&2
  return 1
}

serve portfolio portfolio/dist/server/wrangler.json 3310
serve docs docs/wrangler.jsonc 3313
# The public Diary home reads D1, so use a fresh local database with representative fixture data.
(cd diary && node tests/seed-local.mjs "$lab_dir/diary")
serve diary diary/dist/server/wrangler.json 3311 --var DIARY_ALLOW_PROVIDER_CALLS:false

export CHROME_PATH="${CHROME_PATH:-$(pnpm --filter portfolio-app exec node -p "require('@playwright/test').chromium.executablePath()")}"
cd "$lab_dir"
config="$apps_dir/benchmarks/lighthouserc.cjs"
output="$apps_dir/benchmark-results/lighthouse"
if ! pnpm dlx @lhci/cli@0.18.0 collect --config="$config" "$@"; then
  mkdir -p "$output"
  if [[ -d .lighthouseci ]]; then cp .lighthouseci/lhr-* "$output/" 2>/dev/null || true; fi
  exit 1
fi
pnpm dlx @lhci/cli@0.18.0 upload --config="$config" --outputDir="$output"
