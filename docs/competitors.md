# Competitor review (Day 0, 9 Dec 2026)

Required by SRS 16 phase 0 and risk R-7. Read from each project's public README and commit history.

| Project | Repo | What it is | Live on Onyx | Overlap with Antibody |
|---|---|---|---|---|
| Crucible | [xharshvardhan/crucible-gno](https://github.com/xharshvardhan/crucible-gno) (last commit 4 Dec) | Offline property fuzzer + invariant "prover", static threat-class auditor, on-chain invariant **bounty arena** and verification passport/badge | Yes: `p/` + `r/` under `g1syk24…2mj5`, seeded challenge | Invariants, but checked **before** deploy and as bounties; nothing enforced at call time, no response loop |
| Cartograph | [muradcift/cartograph-gno](https://github.com/muradcift/cartograph-gno) (last commit 2 Dec) | Import-DAG atlas, crossing/banker surface risk profiler, CLI, 6-tool MCP server, Next.js explorer on Vercel | Yes: `p/` + `r/` under `g1svdv…ywpk` | None functionally (static mapping); sets the bar for polish: live explorer, MCP, cover image, 65 s silent video |
| KilnSwitch | [christianlloydcasicas-lab/kilnswitch](https://github.com/christianlloydcasicas-lab/kilnswitch) (last commit 30 Nov) | Feature flags + circuit breaker; admin vs **trip-only guardian**; audit log in gnoweb; 3-line `RequireActive` integration | Yes: control realm + demo vault + `p/` | Closest on the pause side. Guardian model is the same as FR-G-03/04. It has **no detection**: a human must trip it |
| Bastion | not found on GitHub (searched "bastion gno", "bastion" + gno) | Circuit breaker per SRS 2.2 | Unknown | Treat like KilnSwitch; recheck on DoraHacks before submission |

## What this means for Antibody

1. **Nobody detects and responds automatically.** Crucible checks invariants offline; KilnSwitch/Bastion pause only when a person acts. Antibody's guard + watcher trip and herd-immunity loop is still an empty cell (R-7 holds).
2. **KilnSwitch already ships "guardian can trip, never unpause".** Do not pitch that as new; pitch the automatic trip and cross-protocol antibody. Consider a `Breaker` adapter for KilnSwitch (FR-G-40) as a cheap interoperability point.
3. **Polish bar is high.** Cartograph and Crucible both have live Onyx deployments with tx tables, a Vercel app (Cartograph) and an MCP server. Antibody's README needs the same deploy table (path, height, tx hash) and the video must show block heights.
4. **Gnoweb for Onyx is `https://onyx.testnets.gno.land`** (all three link there; verified HTTP 200). This closes the SRS 17 open question; `config/networks/onyx.env` and `web/lib/network.ts` now use it.
5. **Package naming.** Competitors deploy `p/<addr>/<name>` + `r/<addr>/<name>`, which matches C-7 and our `deploy.sh` layout.
