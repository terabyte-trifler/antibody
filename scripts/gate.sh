#!/usr/bin/env bash
# gate.sh <network>: runs the day-1 gate (SRS 14.1) end to end.
#   T-01  filetest (VM only, network independent)
#   T-04  deploy p/<ns>/gatepkg + r/<ns>/gatevictim (import across them),
#         then a deploy outside the namespace must be rejected (Onyx only)
#   T-02/T-03  failing tx lands, state reverts, ANTIBODY: string on RPC
#   T-05  Node reads InfoJSON through vm/qeval
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
. "$ROOT/scripts/lib.sh"
NET=${1:?usage: gate.sh <network>}
load_network "$NET"

log "balances"
for k in "$KEY_NS" "$KEY_NSB" "$KEY_WATCHER" "$KEY_LAB"; do
	a=$(key_addr "$k"); printf '  %-14s %s %s\n' "$k" "$a" "$(abci_query bank/balances/"$a" "" 2>/dev/null || echo '?')" >&2
done

log "T-01 (filetest)"; (cd "$ROOT/gno" && gno test ./r/... ./p/... >&2)
log "T-04 deploy";     "$ROOT/scripts/deploy.sh" "$NET" gate
if [ "$NET" != gnodev ]; then log "T-04 reject"; "$ROOT/scripts/gate/t04-reject.sh" "$NET"; else log "T-04 reject: skipped (gnodev does not enforce namespaces)"; fi
log "T-02/T-03";       "$ROOT/scripts/gate/t02-t03.sh" "$NET"
log "T-05";            node "$ROOT/scripts/gate/t05-qeval.mjs" "$RPC" "gno.land/r/$NS/gatevictim"
log "gate passed on $NET"
