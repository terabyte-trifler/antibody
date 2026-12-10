#!/usr/bin/env bash
# T-40 gas benchmark (NFR-01): guard overhead on a share-ledger withdraw
# with 3 invariants, 1 meter and 1 subscription, against the same withdraw
# unguarded. Uses gnokey -simulate only, so measuring changes no state.
# Usage: scripts/bench.sh <network> [runs]
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
RUNS=${2:-5}
B="gno.land/r/$NS/abbench"
KEY=$(role_key lab)

sim() { # sim <func> <amount> -> gas used
	printf '%s\n' "$PASSWORD" | gnokey maketx call -pkgpath "$B" -func "$1" -args "$2" \
		-home "$KEYHOME" -insecure-password-stdin -gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
		-chainid "$CHAIN_ID" -remote "$RPC" -broadcast -simulate only "$KEY" 2>&1 |
		awk '/GAS USED/ {print $3}'
}

log "setup: deposit and one real call of each (warms storage and the meter)"
GAS_WANTED=$GAS_WANTED gnokey_tx "$KEY" call -pkgpath "$B" -func Deposit -args 1000000 >/dev/null || die "deposit failed"
gnokey_tx "$KEY" call -pkgpath "$B" -func Withdraw -args 1 >/dev/null || die "withdraw failed"
gnokey_tx "$KEY" call -pkgpath "$B" -func WithdrawGuarded -args 1 >/dev/null || die "guarded withdraw failed"

p=(); g=()
for i in $(seq 1 "$RUNS"); do
	p+=("$(sim Withdraw 10)"); g+=("$(sim WithdrawGuarded 10)")
done
python3 - "${p[*]}" "${g[*]}" "$NETWORK" <<'PY'
import statistics, sys
p = [int(x) for x in sys.argv[1].split()]
g = [int(x) for x in sys.argv[2].split()]
mp, mg = statistics.median(p), statistics.median(g)
print(f"network        {sys.argv[3]}")
print(f"plain          {int(mp):>10} gas  (runs: {p})")
print(f"guarded        {int(mg):>10} gas  (runs: {g})")
print(f"guard overhead {int(mg-mp):>10} gas  = {100*(mg-mp)/mp:.1f}% of the plain call")
PY
