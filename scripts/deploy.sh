#!/usr/bin/env bash
# deploy.sh <network> [path-filter]
#
# Deploys every package in scripts/packages.txt (in order) to <network>
# (config/networks/<network>.env). Source is copied to build/<network>/, the
# canonical dev addresses are substituted with the network's key addresses
# (C-7), and each package is sent with addpkg from the key its role names.
#
# On networks with code_submission_policy = inert (Onyx), addpkg stores the
# package inert until the approver enables it; with WAIT_LIVE=1 the script
# polls vm/qpkgmeta_json until "live" before deploying dependants.
# Packages already live are skipped, so the script is safe to re-run.
#
# Set DRY_RUN=1 to build and print the plan without sending anything.
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
. "$ROOT/scripts/lib.sh"

[ $# -ge 1 ] || die "usage: deploy.sh <network> [path-filter]"
load_network "$1"
FILTER=${2:-}
BUILD="$ROOT/build/$NETWORK"

log "network=$NETWORK chain=$CHAIN_ID rpc=$RPC"
log "ns=$NS ns-b=$NSB watcher=$WATCHER lab=$LAB"

rm -rf "$BUILD"; mkdir -p "$BUILD"
grep -vE '^\s*(#|$)' "$ROOT/scripts/packages.txt" | while read -r role tmpl; do
	src="$ROOT/gno/$(expand_path "$tmpl" dev)"
	dst="$BUILD/$(expand_path "$tmpl" net)"
	[ -d "$src" ] || die "missing source dir $src"
	mkdir -p "$dst"
	# Filetests and unit tests are not deployed.
	find "$src" -maxdepth 1 -type f ! -name '*_test.gno' ! -name '*_filetest.gno' -exec cp {} "$dst/" \;
done
substitute_tree "$BUILD"

wait_live() {
	local path=$1 st i
	for i in $(seq 1 60); do
		st=$(pkg_status "$path" 2>/dev/null || echo unknown)
		[ "$st" = live ] && { log "  live: $path"; return 0; }
		sleep 2
	done
	die "$path not live after 120 s (last status: $st)"
}

grep -vE '^\s*(#|$)' "$ROOT/scripts/packages.txt" | while read -r role tmpl; do
	rel=$(expand_path "$tmpl" net)
	path="gno.land/$rel"
	[ -n "$FILTER" ] && [[ $path != *"$FILTER"* ]] && continue
	key=$(role_key "$role")
	st=$(pkg_status "$path" 2>/dev/null || echo unknown)
	if [ "$st" = live ]; then log "skip (live): $path"; continue; fi
	if [ "$st" = inert ] && [ "$WAIT_LIVE" = 1 ]; then log "already submitted, waiting: $path"; wait_live "$path"; continue; fi
	log "addpkg $path (key $key, status $st)"
	if [ "${DRY_RUN:-0}" = 1 ]; then continue; fi
	args=(addpkg -pkgdir "$BUILD/$rel" -pkgpath "$path")
	[ -n "${MAX_DEPOSIT:-}" ] && args+=(-max-deposit "$MAX_DEPOSIT")
	GAS_WANTED=$ADDPKG_GAS_WANTED GAS_FEE=$ADDPKG_GAS_FEE gnokey_tx "$key" "${args[@]}" >&2
	[ "$WAIT_LIVE" = 1 ] && wait_live "$path"
done
log "done"
