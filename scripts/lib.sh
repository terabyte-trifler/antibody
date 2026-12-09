# shellcheck shell=bash
# Shared helpers for deploy.sh and gate.sh. Source after setting ROOT.
#
# Source under gno/ is written against the canonical dev addresses below
# (gnodev test1 seed, indexes 0..3) so `gno test` and gnodev work unchanged.
# For any other network these addresses are substituted with that network's
# keys in a build copy (C-7).

DEV_NS=g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5
DEV_NSB=g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f
DEV_WATCHER=g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg
DEV_LAB=g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem

export PATH="$HOME/go/bin:$PATH"
KEYHOME="$ROOT/.keys"

die() { echo "error: $*" >&2; exit 1; }
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*" >&2; }

load_network() {
	local net=$1 f="$ROOT/config/networks/$1.env"
	[ -f "$f" ] || die "unknown network '$net' (no $f)"
	set -a; . "$f"; set +a
	if [ -n "${PASSWORD_FILE:-}" ]; then
		[ -f "$ROOT/$PASSWORD_FILE" ] || die "missing $PASSWORD_FILE"
		PASSWORD=$(cat "$ROOT/$PASSWORD_FILE")
	fi
	NS=$(key_addr "$KEY_NS"); NSB=$(key_addr "$KEY_NSB")
	WATCHER=$(key_addr "$KEY_WATCHER"); LAB=$(key_addr "$KEY_LAB")
}

key_addr() {
	gnokey list --home "$KEYHOME" 2>/dev/null |
		sed -nE "s/^[0-9]+\. $1 \(.*addr: (g1[a-z0-9]+).*/\1/p" | head -1 |
		grep . || die "key '$1' not in $KEYHOME"
}

role_key() {
	case $1 in
	ns) echo "$KEY_NS" ;; nsb) echo "$KEY_NSB" ;; lab) echo "$KEY_LAB" ;;
	watcher) echo "$KEY_WATCHER" ;; *) die "unknown key role '$1'" ;;
	esac
}

# expand_path "r/<ns>/x" dev|net -> concrete path
expand_path() {
	local p=$1
	if [ "$2" = dev ]; then p=${p//<ns-b>/$DEV_NSB}; p=${p//<ns>/$DEV_NS}
	else p=${p//<ns-b>/$NSB}; p=${p//<ns>/$NS}; fi
	echo "$p"
}

# Rewrites the four dev addresses to the network's addresses in every file under $1.
substitute_tree() {
	local dir=$1
	grep -rlE "$DEV_NS|$DEV_NSB|$DEV_WATCHER|$DEV_LAB" "$dir" 2>/dev/null | while read -r f; do
		sed -i '' -e "s/$DEV_NS/$NS/g" -e "s/$DEV_NSB/$NSB/g" \
			-e "s/$DEV_WATCHER/$WATCHER/g" -e "s/$DEV_LAB/$LAB/g" "$f"
	done
}

# abci_query <path> <data> -> decoded response data on stdout; exit 1 on error
abci_query() {
	local data
	data=$(printf '%s' "$2" | xxd -p | tr -d '\n')
	curl -sS -m 20 "$RPC/abci_query?path=%22$1%22&data=0x$data" | python3 -I -c '
import sys, json, base64
r = json.load(sys.stdin)["result"]["response"]
err = r.get("ResponseBase", {}).get("Error")
if err:
    print(r["ResponseBase"].get("Log") or json.dumps(err), file=sys.stderr); sys.exit(1)
d = r.get("ResponseBase", {}).get("Data")
print(base64.b64decode(d).decode() if d else "")'
}

pkg_status() {
	abci_query vm/qpkgmeta_json "$1" | python3 -I -c 'import sys,json;print(json.load(sys.stdin)["status"])'
}

gnokey_tx() { # gnokey_tx <key> <maketx args...>
	local key=$1; shift
	printf '%s\n' "$PASSWORD" | gnokey maketx "$@" \
		-home "$KEYHOME" -insecure-password-stdin \
		-gas-fee "$GAS_FEE" -gas-wanted "$GAS_WANTED" \
		-chainid "$CHAIN_ID" -remote "$RPC" -broadcast "$key"
}
