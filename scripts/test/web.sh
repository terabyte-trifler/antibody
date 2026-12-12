#!/usr/bin/env bash
# T-50 smoke test: every Mission Control page renders against live chain
# data with no server error, and the numbers match the registry.
# Usage: scripts/test/web.sh <network> [base-url]   (default http://localhost:3000)
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
. "$ROOT/scripts/lib.sh"
load_network "${1:?network}"
. "$ROOT/scripts/test/lib.sh"
BASE=${2:-http://localhost:3000}
R="gno.land/r/$NS/registry"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT

page() { # page <path> -> status, body in $TMP/body, time in $TMP/time
	curl -s -o "$TMP/body" -w '%{http_code} %{time_total}' -m 30 "$BASE$1"
}
check() { # check <label> <path> <must-contain...>
	local label=$1 path=$2; shift 2
	read -r code t <<<"$(page "$path")"
	local miss=""
	for s in "$@"; do grep -qF -- "$s" "$TMP/body" || miss="$miss [$s]"; done
	grep -qE 'Application error|Internal Server Error|Unhandled Runtime Error' "$TMP/body" && miss="$miss [server error text]"
	if [ "$code" = 200 ] && [ -z "$miss" ]; then
		printf '  PASS %-40s %s s\n' "$label" "$t"; PASSES=$((PASSES+1))
	else
		printf '  FAIL %-40s HTTP %s missing:%s\n' "$label" "$code" "$miss"; FAILS=$((FAILS+1))
	fi
}

stats=$(qjson "$R" "StatsJSON()")
ACTIVE=$(jget "$stats" 'd["data"]["activeAntibodies"]')
REALMS=$(jget "$stats" 'd["data"]["protectedRealms"]')
FIRST_REALM=$(jget "$(qjson "$R" "RealmsJSON()")" 'd["data"][0]["path"]')
ABS=$(qjson "$R" "ListAntibodiesJSON(0)")
AB_TOTAL=$(jget "$ABS" 'd["data"]["total"]')
AUTOPSY=$(jget "$ABS" 'next((a["autopsyID"] for a in d["data"]["items"] if a["autopsyID"]), "")')

log "T-50 against $BASE ($NETWORK): $REALMS realms, $ACTIVE active antibodies, $AB_TOTAL total"
PASSES=0; FAILS=0
check "/ (dashboard)" / "Antibody" ">$ACTIVE<" ">$REALMS<" "Herd immunity" "Time to immunity"
check "/antibodies" /antibodies "Antibodies" "$AB_TOTAL"
check "/realms/<first>" "/realms/$FIRST_REALM" "${FIRST_REALM##*/}" "Owner actions"
[ -n "$AUTOPSY" ] && check "/autopsy/$AUTOPSY" "/autopsy/$AUTOPSY" "Verified on-chain facts" "Autopsy #$AUTOPSY"
check "/autopsy/999999 (missing)" /autopsy/999999 "Autopsy not found"
check "/lab" /lab "Attack Lab" "TEST ONLY"
check "/about" /about "About Antibody" "Test only"
check "/adopt" /adopt "Adopt Antibody" "gno.land/p/$NS/antibody"
check "/api/lab" /api/lab "\"exploit\":\"gno.land/r/$NS/exploit\""
read -r code _ <<<"$(page /realms/gno.land/r/nobody/x)"; [ "$code" != 500 ] && { echo "  PASS unknown realm is not a 500           ($code)"; PASSES=$((PASSES+1)); } || { echo "  FAIL unknown realm returned 500"; FAILS=$((FAILS+1)); }
hdr=$(curl -sI -m 10 "$BASE/" | tr -d '\r')
grep -q "frame-ancestors 'none'" <<<"$hdr" && { echo "  PASS CSP header present"; PASSES=$((PASSES+1)); } || { echo "  FAIL CSP header missing"; FAILS=$((FAILS+1)); }
echo "T-50: $PASSES passed, $FAILS failed"
[ "$FAILS" = 0 ]
