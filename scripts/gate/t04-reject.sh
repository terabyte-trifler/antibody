#!/usr/bin/env bash
# T-04 (second half): a deploy to a path outside the deployer's address
# namespace must be rejected. Usage: scripts/gate/t04-reject.sh <network>
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
P=gno.land/r/antibodygate/notmine
printf 'module = "%s"\ngno = "0.9"\n' "$P" > "$tmp/gnomod.toml"
printf 'package notmine\n\nfunc Render(_ string) string { return "x" }\n' > "$tmp/notmine.gno"
out=$(gnokey_tx "$KEY_NS" addpkg -pkgdir "$tmp" -pkgpath "$P" 2>&1 || true)
echo "$out" | grep -iE "error|unauthorized|namespace|OK!" | head -3
if echo "$out" | grep -q "OK!"; then echo "T-04 reject: FAIL (deploy to $P accepted)"; exit 1; fi
echo "T-04 reject: PASS"
