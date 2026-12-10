# Antibody

An opt-in immune system for Gno.land realms. When one realm is attacked, the guard reverts the exploit, every subscribed realm becomes immune within seconds, and an AI-written autopsy is published on-chain from the attacker's own source.

> Status: **Phase 2 (registry) done and live on Onyx** ([on-chain dashboard](https://onyx.testnets.gno.land/r/g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e/registry)) in the build for the Gnome Tavern hackathon. The spec is [`docs/SRS.md`](docs/SRS.md); progress is tracked in its Appendix C.

## Protect your realm

```go
import "gno.land/p/<ns>/antibody"
import "gno.land/r/<ns>/registry"

var shield = antibody.New(antibody.Options{Owner: owner, Guardian: watcher, Name: "My Vault"})
var withdrawals = shield.Meter("withdraw-10blk", 10, 5_000_000_000)

func init() {
	shield.Invariant("solvency", func() bool { return assets >= liabilities })
	shield.Subscribe("antibody", registry.IsBlocked, 1)
}

func Withdraw(cur realm, amount int64) {
	shield.Guard(0, cur, func() { withdrawals.Add(amount); /* existing logic */ })
}

func Trip(cur realm, reason string) { shield.Trip(0, cur, reason) }
func Unpause(cur realm)             { shield.Unpause(0, cur) }
func StatusJSON() string            { return shield.StatusJSON() }
```

A rejected call panics with `ANTIBODY:<PAUSED|BLOCKED|INVARIANT|RATE>:<rule>:<detail>` and reverts. Enrol the realm once with `registry.Enroll(cur, "gno.land/r/<you>/<realm>", "Name")`.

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
# 1. Start a fresh local chain with the four dev accounts funded
scripts/gnodev.sh            # in its own terminal

# 2. Deploy, run the gate and the phase-1 integration
scripts/deploy.sh gnodev
scripts/gate.sh gnodev
scripts/test/phase1.sh gnodev
scripts/test/phase2.sh gnodev

# Watcher (stop it before running the test scripts above)
(cd watcher && go build -o ../build/bin/watcher ./cmd/watcher)
(cd watcher && WATCHER_PASSWORD=devpass ../build/bin/watcher -config config/gnodev.yaml -live)
# The AI Medic runs inside the watcher (medic: in the YAML). It needs Claude
# credentials: `ant auth login` or ANTHROPIC_API_KEY; without them it attaches
# rule-based autopsies. Preview one job without attaching it:
(cd watcher && go build -o ../build/bin/medic ./cmd/medic && ../build/bin/medic -config config/gnodev.yaml -job state/gnodev/medic/done/<id>.json)

# 3. Mission Control against the local chain (omit the variable for mock data)
cd web && npm install && NEXT_PUBLIC_NETWORK=gnodev npm run dev   # live feed streams from the watcher on :8787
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
