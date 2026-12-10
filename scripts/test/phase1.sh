#!/usr/bin/env bash
# Phase-1 on-chain integration (T-10..T-14 against a deployed realm).
# Needs r/<ns>/abtestvault deployed (scripts/deploy.sh). Subscription and
# registry checks live in phase2.sh.
# Roles: owner = ns key, guardian = watcher key, attacker = ns-b key, user = lab key.
# Failing calls are sent with -simulate skip so they land on-chain.
# Usage: scripts/test/phase1.sh <network>
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
. "$ROOT/scripts/test/lib.sh"
V="gno.land/r/$NS/abtestvault"
count() { abci_query vm/qeval "$V.Count()"; }

log "reset"
call "$KEY_NS" "$V" Unpause >/dev/null; call "$KEY_NS" "$V" Reset >/dev/null
sleep 6 # leave the 5-block meter window of any earlier run

log "T-11 invariant + real revert"
expect "legit Do(2) by user"               OK "$(call "$KEY_LAB" "$V" Do 2)"
expect "Do(150) breaks within-capacity"    "ANTIBODY:INVARIANT:within-capacity:" "$(call "$KEY_NSB" "$V" Do 150)"
expect "state reverted (count still 2)"    "(2 int)" "$(count)"

log "T-13 meter"
sleep 6 # empty the 5-block window
expect "Do(8) #1 (one tx per block)"       OK "$(call "$KEY_LAB" "$V" Do 8)"
expect "Do(8) #2"                          OK "$(call "$KEY_LAB" "$V" Do 8)"
expect "Do(8) #3 in window -> RATE"        "ANTIBODY:RATE:moves-5blk:used=" "$(call "$KEY_LAB" "$V" Do 8)"

call "$KEY_NS" "$V" Reset >/dev/null; sleep 6

log "T-10 / T-14 breaker"
expect "user cannot trip"                  "antibody: unauthorized" "$(call "$KEY_LAB" "$V" Trip "x")"
expect "guardian trips"                    OK "$(call "$KEY_WATCHER" "$V" Trip "ANTIBODY:INVARIANT:within-capacity:demo")"
expect "guardian trip again is a no-op"    OK "$(call "$KEY_WATCHER" "$V" Trip "again")"
expect "user Do(1) -> PAUSED"              "ANTIBODY:PAUSED:breaker:paused" "$(call "$KEY_LAB" "$V" Do 1)"
expect "guardian cannot unpause"           "owner only" "$(call "$KEY_WATCHER" "$V" Unpause)"
expect "count untouched by trip (0)"       "(0 int)" "$(count)"
st=$(abci_query vm/qeval "$V.StatusJSON()")
expect "StatusJSON shows paused"           '\"state\":\"paused\"' "$st"
expect "StatusJSON marks invariant failed" '\"lastResult\":\"fail\"' "$st"
expect "Render shows banner"               "PAUSED by Antibody" "$(abci_query vm/qrender "$V:")"
expect "owner unpauses"                    OK "$(call "$KEY_NS" "$V" Unpause)"
expect "user Do(1) works again"            OK "$(call "$KEY_LAB" "$V" Do 1)"

[ $fails -eq 0 ] && log "phase-1 integration PASSED on $NETWORK" || { log "$fails check(s) FAILED"; exit 1; }
