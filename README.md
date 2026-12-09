# Antibody

An opt-in immune system for Gno.land realms. When one realm is attacked, the guard reverts the exploit, every subscribed realm becomes immune within seconds, and an AI-written autopsy is published on-chain from the attacker's own source.

> Status: **Day 0** of the build for the Gnome Tavern hackathon. The spec is [`docs/SRS.md`](docs/SRS.md); progress is tracked in its Appendix C.

## Repository

```
gno/            Gno packages and realms (source uses dev addresses; deploy.sh substitutes)
scripts/        deploy.sh, gate.sh and the day-1 gate checks
config/networks gnodev.env, onyx.env (public endpoints and key names only)
web/            Mission Control (Next.js 15)
docs/           SRS, competitor review
```

## Local development

Requirements: Go 1.22+, Node 20+, and the pinned gno toolchain (`gno`, `gnodev`, `gnokey` v1.8.1 in `$HOME/go/bin`).

```bash
# 1. Start a local chain with the four dev accounts funded (empty workspace)
mkdir -p /tmp/abws && touch /tmp/abws/gnowork.toml && cd /tmp/abws
gnodev local -no-watch -no-examples -empty-blocks \
  -add-account g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5=100000000000000ugnot \
  -add-account g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f=100000000000000ugnot \
  -add-account g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg=100000000000000ugnot \
  -add-account g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem=100000000000000ugnot

# 2. Deploy and run the gate
scripts/deploy.sh gnodev
scripts/gate.sh gnodev

# 3. Mission Control (mock data until the registry lands)
cd web && npm install && npm run dev
```

Gno tests: `cd gno && gno test ./...`. Web tests: `cd web && npm test`.

## Deploying to Onyx (`onyx-1`)

Keys live in `.keys/` (gitignored). Fund `onyx-ns`, `onyx-nsb`, `onyx-watcher` and `onyx-lab` at the faucet, then:

```bash
scripts/gate.sh onyx      # day-1 gate on the real testnet
scripts/deploy.sh onyx    # every package in scripts/packages.txt, waits for "live"
```

## TEST ONLY

Demo and lab realms are intentionally vulnerable and the exploit realm only targets an allowlist of our own realms. They exist to demonstrate the defence.

## Licence

Apache-2.0. Antibody is an independent project and is not affiliated with Gno.land.
