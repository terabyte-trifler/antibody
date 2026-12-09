#!/usr/bin/env bash
# gnodev.sh: starts a fresh local chain with the four dev accounts funded and
# an empty workspace, so scripts/deploy.sh gnodev does the deploying.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
. "$ROOT/scripts/lib.sh"
WS=${GNODEV_WS:-$(mktemp -d)}
: > "$WS/gnowork.toml"
cd "$WS"
args=()
for a in "$DEV_NS" "$DEV_NSB" "$DEV_WATCHER" "$DEV_LAB"; do args+=(-add-account "$a=100000000000000ugnot"); done
exec gnodev local -no-watch -no-examples -empty-blocks -root "$ROOT/vendor-tools/gno" "${args[@]}"
