# Antibody

An opt-in immune system for Gno.land realms. When one realm is attacked, the guard reverts the exploit, every subscribed realm becomes immune within seconds, and an AI-written autopsy is published on-chain from the attacker's own source.

> Status: **Phases 1–5 done; guard, packs, registry and watcher live on Onyx** ([on-chain dashboard](https://onyx.testnets.gno.land/r/g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e/registry)) in the build for the Gnome Tavern hackathon. The spec is [`docs/SRS.md`](docs/SRS.md); progress is tracked in its Appendix C.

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

## Gas cost of the guard (T-40)

`scripts/bench.sh <network>` compares the same share-ledger withdraw in the TEST ONLY realm `r/<ns>/abbench`. One version runs plain. The other runs under `Shield.Guard` with 3 invariants (`vault-solvency`, `vault-backing`, `ledger-sum`), 1 meter and 1 subscription to `registry.IsBlocked`. The numbers come from `gnokey -simulate only` medians over 5 runs, after one warm-up call of each.

| Network | Plain withdraw | Guarded withdraw | Overhead |
|---|---:|---:|---:|
| Onyx (`onyx-1`, 10 Dec 2026) | 3,390,599 gas | 11,004,900 gas | +7,614,301 gas (+224.6%) |
| gnodev v1.8.1 | 3,390,733 gas | 13,227,415 gas | +9,836,682 gas (+290.1%) |

**This misses the SRS target (NFR-01: at most 20% extra gas).** Measuring each feature separately on gnodev shows where the gas goes:

| Added on top of a plain withdraw | Extra gas |
|---|---:|
| `Guard` with no checks (breaker state, caller lookup, depth) | about 0.2M to 0.5M |
| 3 invariants | about 0.9M |
| 1 meter (`Add` plus the window sum) | about 1.4M |
| 1 registry subscription (a cross-realm `IsBlocked` call) | about 4.2M |

The subscription costs the most. The same lookup against a five-entry realm costs only about 1.15M, so most of the subscription cost seems to come from loading the large registry realm's objects, not from the two avl lookups. Possible fixes:
- a slimmer blocklist realm for the guard to read
- a per-block cache in the Shield

Both are for `/v2`: deployed code is immutable.

## Hosting the watcher

`watcher/Dockerfile` builds a static image (about 88 MB, non-root, config baked in from `watcher/config/`). No keys or passwords are baked in.
- **Keybase:** mount it read-write at `/keys`; gnokey takes a lock file. It must hold only the reporter and lab keys, never the namespace keys or mnemonics.
- **Password:** give it through `WATCHER_PASSWORD_FILE`.
- **Claude credentials:** give the Medic `ANTHROPIC_API_KEY`. Without it, the Medic attaches rule-based autopsies.
- **Environment overrides:** set `WATCHER_ORIGINS` to the Mission Control origin(s), comma-separated, so the SSE feed is allowed. `WATCHER_LISTEN`, `WATCHER_RPC`, `WATCHER_KEY_HOME` and `WATCHER_STATE_DIR` override the YAML in the same way.

```bash
docker build -t antibody-watcher watcher/
docker run -d -v /path/to/watcher-keys:/keys -v antibody-state:/state \
  -e WATCHER_PASSWORD_FILE=/keys/password -e ANTHROPIC_API_KEY \
  -e WATCHER_ORIGINS=https://<app>.vercel.app -p 8787:8787 antibody-watcher
```

Mission Control deploys as a Next.js app with root directory `web` and these environment variables:
- `NEXT_PUBLIC_NETWORK=onyx`
- `NEXT_PUBLIC_WATCHER_URL=<public https URL of the watcher>`

Smoke-test any deployment with `scripts/test/web.sh onyx <url>` (T-50).

## TEST ONLY

Demo and lab realms are intentionally vulnerable and the exploit realm only targets an allowlist of our own realms. They exist to demonstrate the defence.

## Licence

Apache-2.0. Antibody is an independent project and is not affiliated with Gno.land.
