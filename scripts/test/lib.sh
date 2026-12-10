# shellcheck shell=bash
# Helpers for scripts/test/*.sh. Source after scripts/lib.sh and load_network.
fails=0

call() { # call <key> <pkg> <func> [args...] -> prints "OK" or the ANTIBODY/antibody error
	local key=$1 pkg=$2 fn=$3; shift 3
	local a=() out
	for x in "$@"; do a+=(-args "$x"); done
	out=$(gnokey_tx "$key" call -pkgpath "$pkg" -func "$fn" ${a[@]+"${a[@]}"} -simulate skip 2>&1)
	if echo "$out" | grep -q "^OK!"; then echo OK; return; fi
	local m
	m=$(echo "$out" | grep -oE "(ANTIBODY:[A-Z]+:[^ \"]*|antibody: [a-z: ]+|registry: [a-z: ]+|abtest[a-z]+: [a-z ]+)" | head -1)
	[ -n "$m" ] && echo "$m" || echo "OTHER: $({ echo "$out" | grep -m1 -E "Data:|log:"; echo "$out" | grep -m1 -iE "error"; } | head -1 | tr -s ' ' | cut -c1-200)"
}
expect() { # expect <name> <want-substring> <got>
	if [[ $3 == *"$2"* ]]; then printf '  PASS %-46s %s\n' "$1" "$3"; else printf '  FAIL %-46s got %q want %q\n' "$1" "$3" "$2"; fails=$((fails+1)); fi
}


# send <key> <pkg> <func> [args...] -> "<txhash> <height>" of a landed tx
# (success or failure), for use as evidence in Publish/LogTrip.
send() {
	local key=$1 pkg=$2 fn=$3; shift 3
	local a=() out
	for x in "$@"; do a+=(-args "$x"); done
	out=$(gnokey_tx "$key" call -pkgpath "$pkg" -func "$fn" ${a[@]+"${a[@]}"} -simulate skip 2>&1)
	echo "$(echo "$out" | sed -nE 's/^TX HASH: +([^ ]+)$/\1/p') $(echo "$out" | sed -nE 's/^HEIGHT: +([0-9]+).*/\1/p')"
}

# qjson <realm> <expr> -> the JSON string a getter returned (unquoted)
qjson() {
	abci_query vm/qeval "$1.$2" | python3 -I -c 'import sys,ast,re
raw=sys.stdin.read().strip()
m=re.match(r"^\((\".*\")\s+string\)$", raw, re.S)
print(ast.literal_eval(m.group(1)) if m else raw)'
}

# jget <json> <python-expr over d> -> value
jget() { python3 -I -c 'import sys,json;d=json.loads(sys.argv[1]);print(eval(sys.argv[2]))' "$1" "$2"; }

# txlog <base64 tx hash> -> the ANTIBODY:... reason recorded for a landed tx
txlog() {
	curl -s "$RPC/tx?hash=0x$(printf '%s' "$1" | base64 -d | xxd -p | tr -d '\n')" | grep -oE "ANTIBODY:[A-Z]+:[a-z0-9-]+" | head -1
}
