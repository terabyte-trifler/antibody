#!/usr/bin/env bash
# Phase-2 on-chain integration: the registry loop the watcher will automate.
#   attack -> reverted INVARIANT tx -> watcher trips + logs + publishes ->
#   attacker blocked (herd immunity) -> autopsy -> JSON getters -> retire.
# Roles: owner = ns, watcher (reporter + guardian) = watcher, attacker = ns-b,
# user = lab. Needs registry + abtestvault deployed.
# Usage: scripts/test/phase2.sh <network>
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
. "$ROOT/scripts/test/lib.sh"
V="gno.land/r/$NS/abtestvault"; R="gno.land/r/$NS/registry"

log "setup"
call "$KEY_NS" "$V" Unpause >/dev/null; call "$KEY_NS" "$V" Reset >/dev/null
r=$(call "$KEY_NS" "$R" Enroll "$V" "abtestvault")
expect "owner enrols abtestvault (or already)" "" "$r"
expect "stranger cannot enrol owner's realm" "unauthorized" "$(call "$KEY_LAB" "$R" Enroll "gno.land/r/$NS/other" "x")"
sleep 6

log "attack (T-20 shape)"
read -r ATX AH <<<"$(send "$KEY_NSB" "$V" Do 150)"
expect "attack tx landed (failed)" "$AH" "$AH"
txinfo=$(curl -s "$RPC/tx?hash=0x$(printf '%s' "$ATX" | base64 -d | xxd -p | tr -d '\n')" | grep -o "ANTIBODY:INVARIANT:within-capacity" | head -1)
expect "RPC shows ANTIBODY:INVARIANT on the tx" "ANTIBODY:INVARIANT:within-capacity" "$txinfo"

log "watcher response (FR-W-20 order: trip, logtrip, publish)"
expect "non-reporter cannot publish (T-15)" "reporter only" "$(call "$KEY_LAB" "$R" Publish "$NSB" "" "" "$V" within-capacity 3 "$ATX")"
expect "watcher trips victim" OK "$(call "$KEY_WATCHER" "$V" Trip "ANTIBODY:INVARIANT:within-capacity:post-call check failed")"
expect "watcher logs trip" OK "$(call "$KEY_WATCHER" "$R" LogTrip "$V" within-capacity "$ATX" "$AH")"
expect "watcher publishes antibody" OK "$(call "$KEY_WATCHER" "$R" Publish "$NSB" "" "" "$V" within-capacity 3 "$ATX")"
expect "republish is idempotent" OK "$(call "$KEY_WATCHER" "$R" Publish "$NSB" "" "" "$V" within-capacity 3 "$ATX")"

stats=$(qjson "$R" "StatsJSON()")
ablist=$(qjson "$R" "ListAntibodiesJSON(0)")
ABID=$(jget "$ablist" 'd["data"]["items"][0]["id"]')
expect "registry realm shows paused" "paused" "$(jget "$(qjson "$R" "RealmsJSON()")" '[r["status"] for r in d["data"] if r["name"]=="abtestvault"][0]')"
expect "newest antibody is the attacker" "$NSB" "$(jget "$ablist" 'd["data"]["items"][0]["callerAddr"]')"
expect "only one active antibody for it" "1" "$(jget "$ablist" 'sum(1 for a in d["data"]["items"] if a["callerAddr"]=="'"$NSB"'" and a["status"]=="active")')"
expect "StatsJSON counts it" "True" "$(jget "$stats" 'd["data"]["activeAntibodies"]>=1 and d["data"]["trips24h"]>=1')"

log "herd immunity (T-23 shape)"
expect "owner unpauses" OK "$(call "$KEY_NS" "$V" Unpause)"
expect "watcher marks realm active" OK "$(call "$KEY_WATCHER" "$R" MarkActive "$V")"
expect "attacker retry -> BLOCKED before fn" "ANTIBODY:BLOCKED:$ABID:" "$(call "$KEY_NSB" "$V" Do 1)"
expect "user still served" OK "$(call "$KEY_LAB" "$V" Do 1)"
expect "count is 1 (attacker reverted)" "(1 int)" "$(abci_query vm/qeval "$V.Count()")"

log "autopsy (FR-R-21..23)"
expect "watcher attaches autopsy" OK "$(call "$KEY_WATCHER" "$R" AttachAutopsy "$ABID" "## Summary\nTEST autopsy." "rule-based" "medic-v0")"
expect "autopsy is immutable" "already attached" "$(call "$KEY_WATCHER" "$R" AttachAutopsy "$ABID" "again" "m" "v")"
AUID=$(jget "$(qjson "$R" "GetAntibodyJSON(\"$ABID\")")" 'd["data"]["autopsyID"]')
expect "autopsy JSON readable" "TEST autopsy." "$(jget "$(qjson "$R" "GetAutopsyJSON(\"$AUID\")")" 'd["data"]["markdown"]')"
expect "autopsy Render page" "AI-generated; verify before acting" "$(abci_query vm/qrender "$R:autopsy/$AUID")"
expect "dashboard Render" "# Antibody registry" "$(abci_query vm/qrender "$R:")"

log "false positive (T-16 shape)"
expect "watcher cannot retire" "victim owner or admin" "$(call "$KEY_WATCHER" "$R" Retire "$ABID" "fp")"
expect "victim owner retires" OK "$(call "$KEY_NS" "$R" Retire "$ABID" "integration test cleanup")"
expect "attacker no longer blocked" OK "$(call "$KEY_NSB" "$V" Do 1)"

[ $fails -eq 0 ] && log "phase-2 integration PASSED on $NETWORK" || { log "$fails check(s) FAILED"; exit 1; }
