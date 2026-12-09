#!/usr/bin/env bash
# T-02 + T-03 against a deployed gatevictim: send a failing Bump(true) with
# -simulate skip so it lands, then check state reverted (T-02) and that the
# ANTIBODY: error string is readable from RPC /tx (T-03).
# Usage: scripts/gate/t02-t03.sh <network>
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
REALM="gno.land/r/$NS/gatevictim"
before=$(abci_query vm/qeval "$REALM.Count()")
out=$(gnokey_tx "$KEY_NS" call -pkgpath "$REALM" -func Bump -args true -simulate skip 2>&1 || true)
hash=$(echo "$out" | sed -nE 's/^TX HASH: +([^ ]+)$/\1/p')
[ -n "$hash" ] || { echo "$out" | tail -5; die "no tx hash: failing tx did not land"; }
sleep 3
after=$(abci_query vm/qeval "$REALM.Count()")
hexhash=$(printf '%s' "$hash" | base64 -d | xxd -p | tr -d '\n')
txres=$(curl -sS "$RPC/tx?hash=0x$hexhash")
err=$(printf '%s' "$txres" | python3 -I -c 'import sys,json;r=json.load(sys.stdin)["result"];print(r["height"], r["tx_result"]["ResponseBase"].get("Log") or r["tx_result"]["ResponseBase"]["Error"])' | grep -o "^[0-9]* \|ANTIBODY:[A-Z]*:[a-z-]*:[^ \"]*" | tr -d '\n')
echo "T-02 count before=$before after=$after"; [ "$before" = "$after" ] && echo "T-02 PASS" || die "T-02 FAIL"
echo "T-03 tx=$hash height+error=$err"; [[ $err == *"ANTIBODY:INVARIANT:gate-solvency:"* ]] && echo "T-03 PASS" || die "T-03 FAIL"
