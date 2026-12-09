#!/usr/bin/env bash
# Phase-1 on-chain integration (T-10..T-14 against a deployed realm).
# Needs r/<ns>/abtestvault + abtestregistry deployed (scripts/deploy.sh).
# Roles: owner = ns key, guardian = watcher key, attacker = ns-b key, user = lab key.
# Failing calls are sent with -simulate skip so they land on-chain.
# Usage: scripts/test/phase1.sh <network>
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
V="gno.land/r/$NS/abtestvault"; R="gno.land/r/$NS/abtestregistry"
fails=0

call() { # call <key> <pkg> <func> [args...] -> prints "OK" or the ANTIBODY/antibody error
	local key=$1 pkg=$2 fn=$3; shift 3
	local a=() out
	for x in "$@"; do a+=(-args "$x"); done
	out=$(gnokey_tx "$key" call -pkgpath "$pkg" -func "$fn" ${a[@]+"${a[@]}"} -simulate skip 2>&1)
	if echo "$out" | grep -q "^OK!"; then echo OK; return; fi
	local m
	m=$(echo "$out" | grep -oE "(ANTIBODY:[A-Z]+:[^ \"]*|antibody: [a-z: ]+|abtest[a-z]+: [a-z ]+)" | head -1)
	[ -n "$m" ] && echo "$m" || echo "OTHER: $(echo "$out" | grep -m1 -E "Data:|error|Error" | tr -s ' ' | cut -c1-160)"
}
count() { abci_query vm/qeval "$V.Count()"; }
expect() { # expect <name> <want-substring> <got>
	if [[ $3 == *"$2"* ]]; then printf '  PASS %-46s %s\n' "$1" "$3"; else printf '  FAIL %-46s got %q want %q\n' "$1" "$3" "$2"; fails=$((fails+1)); fi
}

log "reset"
call "$KEY_NS" "$V" Unpause >/dev/null; call "$KEY_NS" "$V" Reset >/dev/null
call "$KEY_NS" "$R" Unblock "$NSB" >/dev/null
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

log "FR-G-31 subscription stored at init, used in a later tx"
call "$KEY_NS" "$V" Reset >/dev/null; sleep 6
expect "owner blocks attacker in registry" OK "$(call "$KEY_NS" "$R" Block "$NSB")"
expect "attacker Do(1) -> BLOCKED"         "ANTIBODY:BLOCKED:" "$(call "$KEY_NSB" "$V" Do 1)"
expect "user Do(1) still fine"             OK "$(call "$KEY_LAB" "$V" Do 1)"

log "T-10 / T-14 breaker"
expect "user cannot trip"                  "antibody: unauthorized" "$(call "$KEY_LAB" "$V" Trip "x")"
expect "guardian trips"                    OK "$(call "$KEY_WATCHER" "$V" Trip "ANTIBODY:INVARIANT:within-capacity:demo")"
expect "guardian trip again is a no-op"    OK "$(call "$KEY_WATCHER" "$V" Trip "again")"
expect "user Do(1) -> PAUSED"              "ANTIBODY:PAUSED:breaker:paused" "$(call "$KEY_LAB" "$V" Do 1)"
expect "guardian cannot unpause"           "owner only" "$(call "$KEY_WATCHER" "$V" Unpause)"
expect "count untouched by trip (1)"       "(1 int)" "$(count)"
st=$(abci_query vm/qeval "$V.StatusJSON()")
expect "StatusJSON shows paused"           '\"state\":\"paused\"' "$st"
expect "StatusJSON marks invariant failed" '\"lastResult\":\"fail\"' "$st"
expect "Render shows banner"               "PAUSED by Antibody" "$(abci_query vm/qrender "$V:")"
expect "owner unpauses"                    OK "$(call "$KEY_NS" "$V" Unpause)"
expect "user Do(1) works again"            OK "$(call "$KEY_LAB" "$V" Do 1)"

call "$KEY_NS" "$R" Unblock "$NSB" >/dev/null
[ $fails -eq 0 ] && log "phase-1 integration PASSED on $NETWORK" || { log "$fails check(s) FAILED"; exit 1; }
