#!/usr/bin/env bash
# fund.sh <network> [ugnot-each]: splits funds from the ns key to the ns-b,
# watcher and lab keys, so only one key has to go through the faucet.
# Default share: 1/5 of the ns balance each (ns keeps ~2/5 for deploys).
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?usage: fund.sh <network> [ugnot-each]}"
bal=$(abci_query "bank/balances/$NS" "" | tr -dc '0-9')
[ -n "$bal" ] && [ "$bal" -gt 0 ] || die "$KEY_NS ($NS) has no funds; use the faucet first"
each=${2:-$((bal / 5))}
log "$KEY_NS balance ${bal}ugnot; sending ${each}ugnot to each of ns-b, watcher, lab"
for to in "$NSB" "$WATCHER" "$LAB"; do
	cur=$(abci_query "bank/balances/$to" "" | tr -dc '0-9'); cur=${cur:-0}
	if [ "$cur" -ge "$each" ]; then log "  skip $to (has ${cur}ugnot)"; continue; fi
	gnokey_tx "$KEY_NS" send -send "${each}ugnot" -to "$to" >/dev/null
	log "  sent ${each}ugnot -> $to"
done
for k in "$KEY_NS" "$KEY_NSB" "$KEY_WATCHER" "$KEY_LAB"; do
	printf '  %-14s %s\n' "$k" "$(abci_query "bank/balances/$(key_addr "$k")" "")" >&2
done
