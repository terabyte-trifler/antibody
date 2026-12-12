# Antibody — Software Requirements Specification

**Version 1.2** · 12 Dec 2026 · Terabyte Trifler

Antibody is an opt-in immune system for Gno.land realms: it blocks an exploit on the attacked realm, immunizes every other subscribed realm within seconds, and publishes an AI-written autopsy read from the attacker's on-chain source. Version 1.2 adds **contact tracing**: Antibody finds the other realms that share the bug and warns them privately before they are hit. It also adds a **verified vaccine**, a fix that has been proven against a replay of the attack. A Next.js mission-control app makes the whole loop visible, and its Attack Lab lets any judge run the attack from their own wallet and watch Antibody stop it. This SRS specifies everything needed to build, test, demo and submit Antibody to the Gnome Tavern hackathon before the **18 Dec 2026, 01:00 UTC (06:30 IST)** deadline.

## Document control

| Field | Value |
|---|---|
| Product | Antibody (working name; must not use a "Gno" prefix, see C-9) |
| Version | 1.2: immunity network extensions (Section 9A) added on top of 1.1 |
| Target event | Gnome Tavern Hackathon (DoraHacks), submissions close 18 Dec 2026 01:00 UTC / 06:30 IST |
| Target network | Gno.land testnet Onyx (Test17), chain-id `onyx-1`; local development on gnodev |
| Language | Gno (realms and packages), Go (watcher, medic), TypeScript / Next.js (mission-control web app), Markdown via `Render()` (on-chain views) |
| Status | Draft for build |

### Change log (1.0 → 1.1)

| # | Change | Why | Sections |
|---|---|---|---|
| 1 | All package and realm paths move to the deployer's address namespace: `gno.land/p/<ns>/...`, `gno.land/r/<ns>/...` | gno.land docs: custom namespaces are "not currently supported"; deployment is permitted only under `gno.land/{p,r}/{address}/` | C-7, 1.2, 10, App. B |
| 2 | New component: Mission Control, a Next.js web app, with an interactive Attack Lab | User appeal is 20% of the score, and judges may "access, run, and test" submissions | 1.2, 3, 4, 10 (new FR-F), 15 |
| 3 | The exploit realm accepts only an allowlist of our own demo and lab realms | The rules disqualify "submitting malicious code"; a general-purpose attack realm would read as one | C-8, FR-D-13, TH-12 |
| 4 | Lab realms, sandbox antibodies with short expiry, and an automatic lab reset | A judge's own address must not stay blocked, and the lab must be ready for the next visitor | FR-D-17, FR-R-18, FR-W-36 |
| 5 | Registry JSON getters and a watcher SSE event stream | The web app reads structured data and never parses Markdown | FR-R-35, FR-W-35 |
| 6 | Network facts confirmed (Onyx endpoints); prize pool, judging weights and retention criteria taken from the official page | Several open questions in 1.0 were answered | 3.4, 16, 18 |
| 7 | Gno.land `Render()` dashboard kept as the on-chain, verifiable view and the fallback UI | It remains a Gno-native feature and a backup if the web app fails | 2.3, FR-R-30..34 |
| 8 | New post-hackathon section on the Builder Retention Prize | Up to 3× the upfront prize for mainnet usage and adoption | 18.4 |

**How to read this SRS.** Sections 1–4 explain what Antibody is and why it wins. Sections 5–10 are the functional requirements, one per component, each with a stable ID (FR-G, FR-R, FR-W, FR-M, FR-D, FR-F, and FR-I for the v1.2 immunity network in Section 9A). Sections 11–14 define interfaces, quality, security and tests. Sections 15–18 are the demo, schedule, risks and submission checklist.

**Priority keys.** **M** = must ship for the demo. **S** = should ship if time allows. **C** = could ship, first to cut. Requirements use "shall" for M, "should" for S, "may" for C.

**Namespace notation.** `<ns>` is the deployer's bech32 address (for example `g1jg8m...sqf5`). `<ns-b>` is the second "other team" address that deploys Vault B. Paths in this document are written with these placeholders; `scripts/deploy.sh` substitutes the real addresses.

### Change log (1.1 → 1.2, 12 Dec 2026)

| # | Change | Why | Sections |
|---|---|---|---|
| 1 | New component `r/<ns>/immunity`: a companion realm next to the registry for exposures, quorum and a gas-lean `IsBlocked` index | The registry is deployed and immutable; new behaviour goes in a new realm, not a redeploy | 4, 9A, 11.3a |
| 2 | Contact tracing: an exposure scan of all enrolled realms after every autopsy (FR-I-01..08) | Existing tools block the attacker; nobody finds the *other victims* with the same bug | 2.0, 2.6, 9A.1 |
| 3 | Private advisories: exposure details encrypted to the owner's public key, with timed disclosure (FR-I-10..14) | A public "realm X has bug Y" record would be an attack guide | 9A.2, TH-17, TH-18 |
| 4 | Verified vaccine: the Medic's fix is replayed against the attack as a filetest before publication (FR-I-20..25) | A checked fix instead of advice in prose | 9A.3 |
| 5 | Reporter quorum, provisional antibodies and on-chain appeals (FR-I-30..36) | Answers the single-watcher trust critique (TH-02) | 9A.4, TH-19 |
| 6 | Herd-immunity metrics (FR-I-40..43) | Makes the network effect measurable and visible in the demo | 9A.5 |
| 7 | Prior art from 12 Dec research; demo Act 5; judging map; tests T-60..T-71 | Positioning and proof | 2.2, 14.7, 15, 18.2 |

---

## 1. Introduction

### 1.1 Purpose

This SRS defines the functional and non-functional requirements of Antibody v1.1. It is the single source of truth for the build team, the demo video and the hackathon README. Every feature in the demo traces to a requirement ID here (Appendix A).

### 1.2 Scope

Antibody v1.1 consists of seven deliverables:

1. **`p/<ns>/antibody`**, a pure Gno package any realm imports to guard its exported functions with runtime invariants, a pause switch and a threat check.
2. **`r/<ns>/registry`**, a shared realm holding threat fingerprints, trip history, autopsy reports, JSON read APIs and the on-chain `Render()` dashboard.
3. **Watcher**, an off-chain Go service that reads chain events, confirms attacks, trips breakers, writes fingerprints and streams its decisions to the web app.
4. **AI Medic**, an off-chain Go service that fetches the attacker's source from the chain and publishes a plain-English autopsy on-chain.
5. **Invariant packs**, ready-made invariants for GRC20 tokens, vaults and escrows.
6. **Demo kit**: two independent protocols (Vault A, Vault B), an allowlisted exploit realm, lab copies of the vaults and a scripted attack runner.
7. **Mission Control**, a Next.js web app: live dashboard, realm and antibody views, autopsy reader, adoption guide and the Attack Lab, with Adena wallet integration.

**Out of scope for v1.1:** mainnet deployment (planned for the retention period, Section 18.4), decentralised watcher sets, staking or slashing of watchers, mempool-level front-running protection, automatic code patching of victim realms, and user accounts or off-chain databases in the web app.

### 1.3 Definitions

| Term | Meaning |
|---|---|
| Realm | A stateful Gno smart contract under `gno.land/r/<ns>/...` |
| Package | A stateless Gno library under `gno.land/p/<ns>/...` |
| Namespace (`<ns>`) | The deployer's address; the only path prefix that address may deploy under on Onyx |
| Invariant | A boolean property of a realm's state that must hold after every guarded call |
| Guard | The `p/<ns>/antibody` wrapper that runs a function body, then checks invariants and the threat list |
| Trip | Moving a realm's breaker from Active to Paused |
| Fingerprint | A record identifying an attacker: caller address, calling realm path, source-structure hash |
| Antibody | A fingerprint published to the registry that subscribed realms enforce |
| Sandbox antibody | An antibody raised by an Attack Lab realm; it carries a short expiry so visitors are not blocked for long |
| Subscriber | A realm that consults the registry on each guarded call |
| Guardian | The key allowed to trip a breaker and write fingerprints (the watcher's key or the realm owner) |
| Autopsy | The Medic's on-chain report explaining an attack |
| MsgRun | A Gno transaction that executes ephemeral code without deploying a realm |
| Mission Control | The Next.js web app (deliverable 7) |
| Attack Lab | The Mission Control page where a visitor runs the allowlisted exploit against lab realms from their own wallet |

### 1.4 References

- Gno.land documentation, interrealm specification and stdlib (`runtime`, `chain`, `banker`) at docs.gno.land
- Gno.land networks (chain IDs, RPC and indexer endpoints): docs.gno.land/resources/gnoland-networks
- Namespaces: docs.gno.land/resources/users-and-teams and docs.gno.land/resources/gno-packages
- gnodev local development: docs.gno.land/resources/gnodev
- gnomcp, the Gno MCP server for AI agents (mcp.gno.dev, gnoverse/gno-mcp)
- tx-indexer, the Tendermint2 indexer with GraphQL (gnolang/tx-indexer)
- Adena wallet (adena.app) and its injected provider API; GnoScan explorer (gnoscan.io)
- gno-js-client / tm2-js-client for browser and Node RPC access
- EIP-7906, Transaction Assertions via State Diff Opcode (draft), as prior art for post-execution assertions
- Phylax Credible Layer and credible-std, as prior art for assertion-based security
- ERC-7265 circuit breaker proposal, as prior art for on-chain breakers
- Gnome Tavern Hackathon details, rules and terms on DoraHacks (dorahacks.io/hackathon/gnome-tavern/detail)

---

## 2. Product vision and winning thesis

**One line:** when one realm on Gno.land is attacked, every other realm becomes immune within seconds, and the attacked realm writes its own post-mortem, because on Gno the attacker's code is public.

**v1.2 thesis: contact tracing for smart contracts.** An immune system does more than fight the infection in front of it. It tells everyone with the same weakness. After every attack, Antibody:
1. blocks the attacker everywhere (herd immunity)
2. finds every enrolled realm that has the same bug (exposure scan)
3. warns those owners privately (encrypted advisory)
4. hands them a fix that is proven to stop the attack (verified vaccine)

Every step depends on Gno keeping readable source on-chain. On a bytecode chain, steps 2 and 4 would need decompilation and guesswork.

### 2.0 In plain words

Today a hacked contract dies alone, and the next contract gets hit by the same attacker an hour later. Antibody turns one realm's bad day into everyone's vaccine:
- the attack is reverted
- every subscribed realm blocks the attacker within seconds
- realms with the same bug are warned before they are hit (FR-X-01)
- a verified fix is published on-chain (FR-X-02)

### 2.1 The problem

- Exploits finish in under a minute, but most protocols still pause by hand through a multisig, which takes 15–60 minutes.
- Each protocol defends alone. An attacker who hits one protocol can reuse the same exploit on the next one before anyone reacts.
- Post-mortems take days because investigators reverse-engineer attacker bytecode.
- Gno.land has no runtime security layer at all: no invariant enforcement, no shared threat intelligence, no automated response.

### 2.2 Why it is unsolved

| Existing approach | Gap Antibody fills |
|---|---|
| Static scanners (about 11 Gnome Tavern entries, e.g. WardScan, gno-sentinel, Realmguard) | Check code before deploy; blind to live attacks |
| Crucible (fuzzer + invariant arena) | Tests invariants offline; does not enforce them at runtime |
| Bastion, KilnSwitch, QuorumVault (circuit breakers) | Breakers exist, but nothing detects an attack and trips them automatically |
| Phylax Credible Layer (EVM) | Enforced only at the sequencer of L2s that adopt it; not on Gno |
| EIP-7906 (EVM) | Draft; depends on EIP-8141; not on Gno |
| Hypernative, Hexagate (EVM) | Closed SaaS; each customer protected alone; no shared immunity |
| Forta Firewall (EVM, live Nov 2024) | Pre-execution AI risk scoring by an attester network; protocols integrate through a proxy, rollups through their RaaS provider. Risk scores from an outside network, not owner-declared invariants; no published cross-protocol antibody record; no source autopsy. |
| CrossCheck, Bouncer, RealmCheck, RealmGuard (Gno, 2026) | Static analysis, invariant fuzzing and on-chain audit attestations *before* deploy. Complementary: they find bugs ahead of time; Antibody stops the ones they miss, live. |
| Dora (gno.land's own AI security harness, 2026) | Continuous AI auditing of code. No runtime enforcement, no automatic response. |
| `.spec.gno` formal verification RFC (gnolang/gno #6588) | Proves invariants statically. Antibody enforces the same kind of invariant at runtime and could reuse its specs (FR-X-09). |

No project, on Gno or elsewhere, combines runtime invariants, automatic pausing, **cross-protocol immunity** and **source-level autopsy**.

### 2.2a The innovation, stated precisely

| Capability | EVM state of the art (Dec 2026) | Gno.land state of the art | Antibody |
|---|---|---|---|
| Stop the first attack | Phylax assertions at L2 sequencers; Forta Firewall pre-execution screening | None at runtime | In-realm invariants and meters; no chain change |
| Stop the repeat attack elsewhere | Per-customer vendor services | None | Public opt-in registry; blocks by address, calling realm and normalized source hash |
| Find other realms with the same bug | None automatic | None | **Exposure scan** over on-chain source (9A.1) |
| Tell them safely | Private emails from security firms, if any | None | **Advisory encrypted to the owner's key**, with timed disclosure (9A.2) |
| Fix | Human post-mortem, days later | None | **Vaccine invariant proven by replaying the attack** (9A.3) |
| Trust model | A vendor, or the sequencer | n/a | Scoped reporter keys, k-of-n quorum, on-chain appeals (9A.4) |

No system we found does rows 3 to 5 on any chain. The full combination is new.

### 2.3 Why only Gno can do this

1. **Source on-chain.** Every Gno realm and every MsgRun transaction carries readable Gno source. The Medic reads the attack itself, not bytecode.
2. **Interrealm identity.** `runtime.PreviousRealm()` tells a guarded realm exactly which realm or user called it, so antibodies can match the calling realm path.
3. **Composable realms.** One shared registry realm can be imported by any protocol with a single line.
4. **Render().** The dashboard and every autopsy also exist as Markdown pages on gnoweb, served by the chain itself. Mission Control adds the interactive layer on top; `Render()` stays the verifiable source and the fallback UI.
5. **gnomcp.** An AI agent can query chain state and source through a standard MCP interface.
6. **Source-level similarity.** Because every enrolled realm's source is readable, "who else has this bug?" becomes a search over source code, not a research project (FR-I-02).
7. **Replayable proof.** The Medic can rebuild the victim, the attacker and a candidate fix as a local `gno test` filetest, then prove the fix against the real attack (FR-I-21).

### 2.4 Positioning in Gnome Tavern

Of 341 submissions, the largest clusters are escrow and bounty apps (84), games (68), DeFi (52), dev tools (52), AI agents (50) and social (50). Security entries are mostly static scanners. Antibody occupies an empty cell: live, cross-protocol, Gno-native defence with an AI component and a hands-on lab. That matches the hackathon tags (Smart Contracts, AI, DeFi) and gives judges a story, not a feature list.

The official judging weights are: **technical quality 40%**, **user appeal 20%**, **creativity 20%**, **docs and demo 20%**. Section 18.2 maps Antibody to each.

### 2.5 Success criteria for the hackathon

- The 90-second video shows all four acts live on Onyx: block, immunize, herd-reject, autopsy.
- A judge with a fresh Adena wallet can complete the Attack Lab on the deployed web app in under 3 minutes, including faucet funding.
- A third-party realm can adopt Antibody by adding one import and wrapping its functions (shown in the README in under 15 lines).
- Mission Control and the registry `Render()` dashboard both show live data with real trip history.
- All Must requirements in Sections 5–10 pass their acceptance tests in Section 14.

---

## 3. Overall description

### 3.1 Product perspective

Antibody is a new, self-contained security layer. It sits inside protocols (the guard package), beside them (the registry realm), off-chain (watcher and medic) and in front of users (Mission Control). It integrates with existing Gno infrastructure: gnokey for service signing, Adena for visitor signing, tx-indexer for events, gnomcp for AI access to chain state, gnoweb for on-chain views. It can plug into third-party breakers such as Bastion or KilnSwitch through an adapter interface, but does not depend on them.

### 3.2 Product functions

1. **Guard:** run each protected call, then check invariants, the pause flag and the threat list; revert on failure.
2. **Detect:** emit a structured event when a guard rejects a call, and let the watcher confirm it.
3. **Respond:** trip the victim's breaker so retries and variants fail.
4. **Immunize:** publish the attacker's fingerprint so every subscriber rejects it.
5. **Diagnose:** read the attacker's source and publish an autopsy.
6. **Display:** show live status, antibodies, trips and autopsies in Mission Control and on gnoweb.
7. **Recover:** let the realm owner review, unpause and retire false-positive antibodies.
8. **Try:** let any visitor run the allowlisted attack against lab realms from their own wallet and watch every step.

### 3.3 User classes

| User | Goal | Interacts through |
|---|---|---|
| Protocol developer | Protect a realm with minimal code | Imports `p/<ns>/antibody`, registers invariants; `/adopt` page |
| Protocol owner / guardian | Respond to incidents, unpause, manage trust | Mission Control with Adena, or gnokey calls to the realm and registry |
| End user of a protected protocol | Use the protocol safely | Normal calls; sees pause notice in `Render()` and Mission Control |
| Watcher operator | Run detection and response | Watcher service config and key |
| Judge / visitor | Understand and try the product | Mission Control and Attack Lab with Adena |
| Security researcher | Inspect attacks and autopsies | Mission Control autopsy pages; registry dashboard on gnoweb |
| Attacker (adversary) | Drain funds | Exploit realm or MsgRun |

### 3.4 Operating environment

- **On-chain:** Gno.land testnet Onyx (Test17), chain-id `onyx-1`, RPC `https://rpc.onyx.testnets.gno.land:443` (alias `https://rpc.latest.testnets.gno.land:443`), WebSocket `wss://rpc.onyx.testnets.gno.land:443/websocket`, indexer `https://indexer.onyx.testnets.gno.land/graphql`, faucet via faucet.gno.land. Local development on gnodev. Gno language version current at build time (`gno = "0.9"` or later in `gnomod.toml`).
- **Off-chain services:** Go 1.22+ on Linux or macOS; tx-indexer GraphQL endpoint (public Onyx indexer or self-hosted); an LLM API for the Medic. Services are hosted on a public host reachable from the web app over HTTPS (small VPS, Fly.io or Cloud Run).
- **Web app:** Next.js 15 (App Router, TypeScript, Tailwind CSS) on Node 20+, deployed to Vercel. Runs in current Chrome, Firefox, Safari and Edge; responsive down to 375 px width.
- **Wallets:** Adena browser extension for visitors and owners in the web app; gnokey CLI for services and scripts.

### 3.5 Design and implementation constraints

- **C-1** Gno is deterministic: no clock beyond block height and time, no randomness, no network calls inside realms.
- **C-2** A panic aborts the transaction and reverts all its state changes, including any flag the guard tries to set. Persistent responses (trip, fingerprint) must therefore come from a separate transaction.
- **C-3** Gas: guard overhead per call must stay small; invariants must be O(1) over maintained totals, never loops over all balances.
- **C-4** Interrealm rules: exported realm functions take `cur realm` and are called with `cross`; the guard must be correct under these semantics.
- **C-5** Time box: eight build days plus one buffer day before 18 Dec 2026 01:00 UTC.
- **C-6** Hackathon rules: a live deployment on the Gno.land testnet with the deployment link, a public repo, a genuine Gno component (realm or package), a README, a demo video and a short description. Mockups, slides and undeployed code are not eligible.
- **C-7 Namespaces.** Custom namespaces are not supported on Onyx. Every package and realm is deployed under the deployer's address: `gno.land/p/<ns>/...` and `gno.land/r/<ns>/...`. The package name in source must match the last path element. Import paths and `gnomod.toml` module paths are generated by `scripts/deploy.sh` from one configured address.
- **C-8 No malicious code.** The rules disqualify "submitting malicious code". Attack code shall be minimal, labelled "TEST ONLY", and able to target only our own intentionally vulnerable demo and lab realms (FR-D-13).
- **C-9 Naming.** The project name, domain and branding shall not use a "Gno" prefix or imply an official connection to Gno.land.
- **C-10 No secrets in the browser.** The web app holds no private keys or API keys. Every transaction it sends is signed by the visitor's own Adena wallet.

### 3.6 Assumptions and dependencies

- **A-1** A calling realm cannot `recover()` a panic raised inside a crossing call it made. This is the foundational assumption and is the first test built (T-01). If false, see Risk R-1.
- **A-2** Guard rejections can be observed off-chain from failed transactions (error message and/or events) via tx-indexer or RPC.
- **A-3** Deployed realm source is retrievable via RPC (`vm/qfile`) and MsgRun source via the transaction body.
- **A-4** Testnet faucet GNOT is enough for deployments, demo transactions and lab visitors.
- **A-5** An LLM API key is available to the Medic; if not, the Medic falls back to a rule-based template report.
- **A-6** Onyx state persists across coordinated upgrades (per the networks page), although the rules warn the testnet may be reset at any time.
- **A-7** Adena supports `onyx-1` (built-in or as a custom network) and exposes `DoContract` for `MsgCall` from a web page.
- **A-8** `vm/qeval` can call exported read-only registry functions that return strings, so the web app can fetch JSON.

---

## 4. System architecture

The on-chain guard stops the first attack by itself; the off-chain loop turns that revert into a pause, a shared antibody and an autopsy within seconds; Mission Control shows every step as it happens.

```
                         On-chain · Gno.land Onyx (onyx-1)
 ┌──────────────┐ 1 attack ┌──────────────────────┐          ┌───────────────────────────┐
 │ Attacker /   │────────▶ │ Vault A (r/<ns>/...) │          │ Vault B (r/<ns-b>/lendb)  │
 │ Lab visitor  │          │ p/<ns>/antibody Guard│          │ subscribes to registry    │
 │ exploit realm│─────5 retry on Vault B────────────────────▶│ rejects with BLOCKED      │
 │ (allowlisted)│          └──────────▲───────────┘          └────────────┬──────────────┘
 └──────┬───────┘                     │ 4 Trip()                          │ IsBlocked()
        │                             │                     ┌─────────────▼──────────────┐
        │ 2 reverted tx               │          4 Publish  │ r/<ns>/registry            │
        │                             │     ┌──────────────▶│ antibodies · trips ·       │
        │                             │     │      6 Autopsy│ autopsies · JSON getters · │
        │                             │     │     ┌────────▶│ Render() dashboard         │
        │                             │     │     │         └─────────────▲──────────────┘
 ───────┼─────────────────────────────┼─────┼─────┼───────────────────────┼──── off-chain ──
        ▼                             │     │     │                       │ vm/qeval, ws
 ┌──────────────┐   3   ┌─────────────┴─────┴┐  ┌─┴──────────┐   ┌────────┴──────────────┐
 │ tx-indexer / │──────▶│ Watcher (Go)       │─▶│ AI Medic   │   │ Mission Control       │
 │ RPC polling  │       │ parse, trip,       │  │ (Go) + LLM │   │ Next.js on Vercel     │
 └──────────────┘       │ publish, SSE feed  │  └────────────┘   │ Adena for visitor txs │
                        └─────────┬──────────┘                   └────────▲──────────────┘
                                  └──────────── 7 SSE /events ────────────┘
```

**Sequence.** (1) The attacker (or a lab visitor) calls Vault A; the guard's invariant fails and the transaction reverts. (2) tx-indexer surfaces the reverted transaction with its `ANTIBODY:` error. (3) The watcher parses it. (4) The watcher trips Vault A and publishes an antibody to the registry. (5) The attacker retries on Vault B, whose guard calls `IsBlocked()` and rejects. (6) The Medic reads the attacker's source, asks the LLM for a structured analysis, and attaches the autopsy to the registry. (7) Throughout, the watcher streams each decision to Mission Control, which also reads chain state directly.

| Component | Runs where | Trust needed |
|---|---|---|
| `p/<ns>/antibody` guard | Inside each protected realm | None: pure on-chain logic |
| `r/<ns>/registry` | One shared realm | Reporter keys (scoped, logged, revocable) |
| Watcher | Off-chain Go service | Holds guardian and reporter key; lab-owner key for lab realms only |
| AI Medic | Off-chain Go service + LLM API | Output is advisory only, never triggers actions |
| Mission Control | Next.js on Vercel, visitor's browser | None: reads public chain data; visitors sign their own txs; holds no keys |

---

## 5. Functional requirements: `p/<ns>/antibody` (guard package)

`p/<ns>/antibody` is a stateless package; each adopting realm holds its own `*antibody.Shield` value as realm state. One import and one wrapper per exported function is the whole integration.

### 5.1 Shield lifecycle

| ID | Requirement | Pri |
|---|---|---|
| FR-G-01 | The package shall provide `New(opts Options) *Shield` that a realm stores at init, with the realm's owner address and an optional guardian address. | M |
| FR-G-02 | A Shield shall hold a state machine with three states: Active, Paused, Retired. New Shields start Active. | M |
| FR-G-03 | Only the owner or guardian shall be able to call `Trip(reason string)`, moving Active to Paused. | M |
| FR-G-04 | Only the owner shall be able to call `Unpause()`, moving Paused to Active. The guardian shall not unpause. | M |
| FR-G-05 | The owner shall be able to rotate the guardian with `SetGuardian(addr)`, and transfer ownership with `TransferOwner(addr)`. | S |

### 5.2 Guarding calls

| ID | Requirement | Pri |
|---|---|---|
| FR-G-10 | The package shall provide `Guard(fn func())` which, in order: (1) rejects if Paused, (2) rejects if the caller matches an antibody (5.4), (3) runs `fn`, (4) evaluates every registered invariant, (5) updates rolling-window meters, (6) rejects if any check fails. | M |
| FR-G-11 | A rejection shall `panic` with a structured, machine-parseable message: `ANTIBODY:<code>:<invariant-or-rule-id>:<detail>`, where code is one of PAUSED, BLOCKED, INVARIANT, RATE. | M |
| FR-G-12 | Before panicking on INVARIANT or RATE, the guard shall attempt to emit a `chain.Emit("AntibodyReject", ...)` event with code, rule id, caller address, calling realm path and block height. Because the panic reverts the transaction, the watcher shall not rely on this event alone (see FR-W-03). | S |
| FR-G-13 | Read-only functions and `Render()` shall not require the guard. When Paused, `Render()` shall show a pause banner via `shield.Banner()`. | M |
| FR-G-14 | The guard shall be safe to nest: an inner guarded call inside an outer guarded call of the same realm shall evaluate invariants once, at the outermost exit. | S |
| FR-G-15 | The guard shall support an allowlist of trusted caller realms (e.g. the realm's own helper realms) exempt from antibody checks but never from invariants. | C |

### 5.3 Invariants and meters

| ID | Requirement | Pri |
|---|---|---|
| FR-G-20 | A realm shall register invariants with `shield.Invariant(id string, check func() bool)`. IDs are unique, short slugs shown in rejections, Mission Control and the dashboard. | M |
| FR-G-21 | Invariants shall be evaluated after `fn` on the post-call state, in registration order, and stop at the first failure. | M |
| FR-G-22 | The package shall provide `shield.Meter(id string, windowBlocks int64, limit int64)` returning a meter the realm increments with `m.Add(amount)` inside `fn`. If the sum inside the window exceeds `limit`, the guard rejects with RATE. | M |
| FR-G-23 | Meters shall store per-block buckets so evaluation is O(window buckets), bounded by a configured maximum (default 256). | M |
| FR-G-24 | The owner shall be able to add, disable or re-enable an invariant or meter at runtime; every change shall be visible in `Render()`. | S |
| FR-G-25 | The package shall expose `shield.Status()` returning state, invariant list with last result, meters with current usage, trip count and last trip reason. | M |
| FR-G-26 | The package shall expose `shield.StatusJSON() string`, a JSON encoding of `Status()` that protected realms re-export for Mission Control. | M |

### 5.4 Antibody enforcement (subscription)

| ID | Requirement | Pri |
|---|---|---|
| FR-G-30 | A Shield may subscribe to one or more registries with `shield.Subscribe(registryPath string, minSeverity int)`. | M |
| FR-G-31 | On each guarded call, the Shield shall query each subscribed registry's `IsBlocked(callerAddr, callerRealmPath) (bool, antibodyID)` and reject with BLOCKED on a match. | M |
| FR-G-32 | The caller identity shall come from `runtime.PreviousRealm()`: its address and, if it is a code realm, its package path. For direct user calls and MsgRun, the user address is used. | M |
| FR-G-33 | A realm owner shall be able to locally override (ignore) a specific antibody ID to handle false positives without leaving the registry. | S |
| FR-G-34 | Registry lookups shall be O(1) map reads (AVL tree), so subscription adds constant gas per call. | M |

### 5.5 Breaker adapters

| ID | Requirement | Pri |
|---|---|---|
| FR-G-40 | The package shall define a `Breaker` interface (`IsPaused() bool`, `Trip(reason)`) so a realm can delegate pause state to an existing breaker such as Bastion or KilnSwitch. | C |
| FR-G-41 | The default Breaker shall be the Shield's own state machine. | M |

---

## 6. Functional requirements: `r/<ns>/registry`

The registry is the shared immune memory of Gno.land: one realm that stores antibodies, protected-realm enrolments, trip history and autopsies, serves JSON to Mission Control, and renders the on-chain dashboard.

### 6.1 Enrolment and roles

| ID | Requirement | Pri |
|---|---|---|
| FR-R-01 | A realm owner shall enrol a protected realm with `Enroll(cur realm, realmPath, displayName string)`; the registry records owner, path, enrol height, status and a `lab` flag (default false). | M |
| FR-R-02 | The registry shall keep a set of **reporters** (watcher keys). Only the registry admin may add or remove reporters in v1.1. | M |
| FR-R-03 | The registry admin role shall be transferable, and the admin shall be able to hand it to a DAO realm address. | S |
| FR-R-04 | Each enrolled realm owner may choose which reporters they trust for their own realm (per-realm reporter allowlist). | C |

### 6.2 Antibodies

| ID | Requirement | Pri |
|---|---|---|
| FR-R-10 | A reporter shall publish an antibody with `Publish(cur realm, callerAddr, callerRealmPath, sourceHash, victimRealm, ruleID, severity, txHash)`, which returns an antibody ID. | M |
| FR-R-11 | `Publish` shall require evidence: the victim realm must be enrolled, and the reporter must supply the failed transaction hash. | M |
| FR-R-12 | The registry shall index antibodies by caller address and by caller realm path for O(1) `IsBlocked` lookups. | M |
| FR-R-13 | `IsBlocked(addr, realmPath) (bool, string)` shall be a public, read-only function callable by any realm. | M |
| FR-R-14 | Each antibody shall have a severity 1–3, a status (Active, Retired) and an optional expiry block height. Expired antibodies return false from `IsBlocked`. | M |
| FR-R-15 | The victim realm's owner or the admin shall be able to retire an antibody (false-positive path), with a reason recorded. | M |
| FR-R-16 | The registry should match **source-structure hashes**: if a newly deployed realm's normalized-AST hash equals an active antibody's, the watcher may publish a linked antibody for the new path without a new attack. | S |
| FR-R-17 | The registry shall record the publishing reporter for every antibody and keep a per-reporter count of retired (false-positive) antibodies. | S |
| FR-R-18 | Antibodies whose victim is a lab realm (FR-R-01 `lab` flag) shall always carry an expiry, at most `labMaxExpiry` blocks after creation (default 200), and shall be shown as "sandbox" in every view. | M |

### 6.3 Trips and autopsies

| ID | Requirement | Pri |
|---|---|---|
| FR-R-20 | A reporter shall log a trip with `LogTrip(cur realm, victimRealm, ruleID, txHash, height)`; every view lists trips newest first. | M |
| FR-R-21 | The Medic's key (a reporter) shall attach an autopsy to an antibody with `AttachAutopsy(cur realm, antibodyID, markdown string)`, size-capped (default 8 KB). | M |
| FR-R-22 | Each autopsy shall be rendered at `/r/<ns>/registry:autopsy/<id>`. | M |
| FR-R-23 | An autopsy shall be immutable once attached; corrections are appended as dated addenda. | S |

### 6.4 On-chain dashboard (`Render`)

| ID | Requirement | Pri |
|---|---|---|
| FR-R-30 | `Render("")` shall show a home page: counts of protected realms, active antibodies, trips in the last 24 h (by block time) and blocked calls; the five latest events; links to sub-pages and to Mission Control. | M |
| FR-R-31 | `Render("realms")` shall list enrolled realms with status (Active or Paused) and last trip. | M |
| FR-R-32 | `Render("antibodies")` shall list antibodies with caller, realm path, severity, victim, status, sandbox flag and autopsy link. | M |
| FR-R-33 | `Render("realm/<path>")` shall show one realm's invariants, meters, trip history and blocked-call count (pulled from the realm's `Status()` where exported). | S |
| FR-R-34 | The dashboard shall render correctly in gnoweb Markdown with no external assets. | M |

### 6.5 Read APIs for Mission Control

| ID | Requirement | Pri |
|---|---|---|
| FR-R-35 | The registry shall export read-only functions returning JSON strings: `StatsJSON()`, `RealmsJSON()`, `ListAntibodiesJSON(page int)`, `GetAntibodyJSON(id)`, `ListTripsJSON(page int)`, `GetAutopsyJSON(id)`. Pages hold at most 50 records. Field names match Section 11.4. | M |
| FR-R-36 | Every JSON response shall include the block height at which it was computed, so the web app can show data freshness. | M |

---

## 7. Functional requirements: Watcher service

The watcher is a single Go binary that turns a reverted attack into a persistent defence: it sees the guard's rejection, trips the victim, logs the trip and publishes the antibody, all within seconds, and streams each decision to Mission Control.

### 7.1 Ingestion

| ID | Requirement | Pri |
|---|---|---|
| FR-W-01 | The watcher shall subscribe to new blocks via tx-indexer GraphQL subscriptions, with RPC polling (`/block`, `/block_results`) as fallback. | M |
| FR-W-02 | The watcher shall filter transactions that call any enrolled realm (read from the registry at start and refreshed every N blocks). | M |
| FR-W-03 | The watcher shall detect guard rejections by parsing failed transactions' error logs for the `ANTIBODY:` prefix (FR-G-11). Events (FR-G-12) are used when present. | M |
| FR-W-04 | The watcher shall extract: victim realm, rejection code, rule ID, signer address, calling realm path (from the message: MsgCall caller path, MsgRun, or nested call info), tx hash and height. | M |
| FR-W-05 | The watcher shall persist a cursor (last processed height) to disk so restarts neither skip nor double-process blocks. | M |

### 7.2 Decision policy

| ID | Requirement | Pri |
|---|---|---|
| FR-W-10 | Codes INVARIANT and RATE shall be treated as attack signals. PAUSED and BLOCKED shall be counted for the dashboard but not re-reported. | M |
| FR-W-11 | The policy shall be configurable per realm: trip on first signal (demo default), or after K signals within W blocks. | M |
| FR-W-12 | The watcher shall dry-run (simulate) the failing call against current state before acting, to filter out transient or benign failures, when the RPC supports simulation. | S |
| FR-W-13 | The watcher shall never publish an antibody against an address on its configured allowlist (realm owners, known integrators). | M |

### 7.3 Response

| ID | Requirement | Pri |
|---|---|---|
| FR-W-20 | On an attack signal, the watcher shall in order: (1) call `Trip` on the victim realm, (2) call `LogTrip` on the registry, (3) call `Publish` on the registry, (4) enqueue an autopsy job for the Medic. | M |
| FR-W-21 | Steps 1–3 shall be sent as separate transactions so a failure in one does not block the others; each shall retry up to 3 times with backoff. | M |
| FR-W-22 | End-to-end time from the attack block to the trip transaction landing shall be at most 2 blocks under normal testnet conditions (target; measured in T-30). | M |
| FR-W-23 | The watcher shall sign with a dedicated guardian/reporter key stored in a gnokey keybase, never in source or logs. | M |
| FR-W-24 | The watcher shall be idempotent: a second signal for an already-paused realm or an already-active antibody shall not create duplicates. | M |

### 7.4 Operations

| ID | Requirement | Pri |
|---|---|---|
| FR-W-30 | Configuration shall come from one YAML file: RPC and indexer URLs, chain ID, key names, registry path, per-realm policies, lab settings, allowlist, allowed web origins. | M |
| FR-W-31 | The watcher shall log each decision as one JSON line (signal, decision, tx hashes) for the demo and debugging. | M |
| FR-W-32 | The watcher shall expose a `/healthz` HTTP endpoint and a terminal "live feed" mode with coloured lines for the demo video. | S |
| FR-W-33 | The watcher may post an alert to Telegram or Discord webhooks. | C |
| FR-W-34 | The watcher may run the source-hash matcher (FR-R-16) on every new `addpkg` transaction. | C |
| FR-W-35 | The watcher shall expose `GET /events` as a Server-Sent Events stream of the same decision records as FR-W-31 (signal, trip, logtrip, publish, autopsy-queued, autopsy-attached, lab-reset), each with tx hash and height. It shall replay the last 50 events to a new subscriber, send a heartbeat every 15 s, and allow CORS only from configured web origins. The stream is read-only and carries no secrets. | M |
| FR-W-36 | **Lab reset.** For realms with the `lab` flag, the watcher shall unpause the realm with a separate lab-owner key a configured number of blocks after a trip (default 20). The lab-owner key shall be distinct from the guardian/reporter key and shall own only lab realms. Each reset is logged and streamed. | M |
| FR-W-37 | The watcher may expose `POST /lab/reset` that triggers FR-W-36 early, rate-limited to one call per 30 s per IP. | C |

---

## 8. Functional requirements: AI Medic

The Medic is the "wow" moment: seconds after an attack, it reads the attacker's actual Gno source from the chain and publishes a plain-English autopsy as an on-chain page.

### 8.1 Evidence collection

| ID | Requirement | Pri |
|---|---|---|
| FR-M-01 | The Medic shall consume autopsy jobs from the watcher (local queue or HTTP) containing antibody ID, victim realm, rule ID, tx hash. | M |
| FR-M-02 | For a calling realm, the Medic shall fetch every source file of that realm via RPC `vm/qfile` (or gnomcp's read tool). | M |
| FR-M-03 | For a MsgRun attack, the Medic shall extract the embedded Gno source from the transaction body. | M |
| FR-M-04 | The Medic shall fetch the victim realm's guarded function source and the failing invariant's code so the model sees both sides. | M |
| FR-M-05 | The Medic should collect the victim's `Status()` before and after (meters, invariant values) as context. | S |

### 8.2 Analysis

| ID | Requirement | Pri |
|---|---|---|
| FR-M-10 | The Medic shall prompt an LLM with a fixed, versioned template: attacker source, victim source, violated rule, tx facts. It shall request a strict JSON response. | M |
| FR-M-11 | The JSON shall contain: `summary` (≤ 2 sentences), `attack_steps` (ordered list), `root_cause` (victim-side weakness), `invariant_that_caught_it`, `would_have_lost` (estimate from victim state, or "unknown"), `suggested_fix` (text plus an optional Gno snippet), `confidence` (low/medium/high). | M |
| FR-M-12 | The Medic shall validate the JSON schema; on failure it shall retry once, then fall back to a rule-based template using only verified facts. | M |
| FR-M-13 | The Medic shall never include secrets, private keys or user personal data in prompts or reports. Only public chain data is sent. | M |
| FR-M-14 | The Medic shall label the report "AI-generated; verify before acting" and show the model name and prompt version. | M |
| FR-M-15 | The Medic may compute a normalized-AST hash of the attacker source (strip identifiers, comments, whitespace) and return it for FR-R-16. | S |
| FR-M-16 | The Medic may expose its analysis as an MCP tool so other agents can request autopsies through gnomcp-compatible clients. | C |
| FR-M-17 | For lab attacks, the Medic shall reuse the autopsy of the first attack with identical source (by source hash) and attach it with a "repeat of autopsy #N" note, to keep lab latency low and LLM cost bounded. | S |

### 8.3 Publication

| ID | Requirement | Pri |
|---|---|---|
| FR-M-20 | The Medic shall render the JSON into Markdown (headings, numbered steps, a code block for the fix, and a separate "Verified on-chain facts" section) within the 8 KB cap, and call `AttachAutopsy`. | M |
| FR-M-21 | Time from job receipt to autopsy on-chain shall be under 60 seconds at the 90th percentile in the demo environment. | M |
| FR-M-22 | Each autopsy shall link to: the attacker realm source on gnoweb, the failed tx on GnoScan, the victim realm and the antibody record. | M |

---

## 9. Functional requirements: invariant packs and demo kit

### 9.1 Invariant packs (`p/<ns>/antibody/packs/...`)

Each pack is a helper that registers proven invariants on a Shield given pointers to the realm's maintained totals.

| ID | Pack | Invariants | Pri |
|---|---|---|---|
| FR-D-01 | `grc20` | Total supply equals tracked sum of balances; supply changes only through mint and burn paths; no balance negative | M |
| FR-D-02 | `vault` | Assets held (banker balance of realm) ≥ total liabilities (sum of shares × price); share price never decreases outside fee events; withdraw meter per window | M |
| FR-D-03 | `escrow` | Locked funds ≥ sum of open escrows; a released escrow cannot be released again; payout ≤ deposit | S |
| FR-D-04 | `amm` | Constant product k never decreases after a swap (excluding fees); reserves match banker balances | C |

Each pack shall ship with tests proving it passes on correct behaviour and fails on at least one seeded bug.

### 9.2 Demo kit

| ID | Requirement | Pri |
|---|---|---|
| FR-D-10 | **Vault A** (`r/<ns>/vaulta`): a GNOT deposit vault with a deliberate, realistic bug: the withdraw path updates the share balance after the send, and its rounding lets a crafted sequence withdraw more than deposited. Guarded by the `vault` pack and a withdraw meter. | M |
| FR-D-11 | **Vault A-unguarded** (`r/<ns>/vaultaunguarded`): the identical code without the Shield, to show the counterfactual drain. It is used only in the recorded demo and is never reachable from the Attack Lab. | M |
| FR-D-12 | **Vault B** (`r/<ns-b>/lendb`): a different protocol (a simple lending pool) deployed from a second key, so it lives in a different namespace, subscribed to the registry but never attacked directly in the demo. | M |
| FR-D-13 | **Exploit realm** (`r/<ns>/exploit`): performs the attack sequence against a target path given as an argument, **only if that path is on a hard-coded allowlist** of our own demo and lab realms (Vault A, Vault A-unguarded, Vault B, Lab Vault, Lab Lend). Any other target panics with "TEST ONLY: target not allowlisted". The same code is reused against Vault B. | M |
| FR-D-14 | **Attack runner** script: a shell or Go script that funds accounts from the faucet, deploys everything (substituting `<ns>` and `<ns-b>`), runs the attack on A-unguarded, then A, then B, with timestamps for the video. | M |
| FR-D-15 | A **MsgRun variant** of the attack shall exist to prove the Medic reads ephemeral source too. | S |
| FR-D-16 | Demo and lab realms shall carry a clear "TEST ONLY: intentionally vulnerable" notice in source, `Render()`, Mission Control and the README. | M |
| FR-D-17 | **Lab realms** (`r/<ns>/labvault`, `r/<ns-b>/lablend`): copies of Vault A and Vault B enrolled with the `lab` flag, owned by the lab-owner key, and used only by the Attack Lab, so lab visitors never disturb the realms used in the recorded demo. | M |
| FR-D-18 | Every guarded demo and lab realm shall re-export `StatusJSON()` (FR-G-26). | M |

### 9.3 On-chain pages

| ID | Requirement | Pri |
|---|---|---|
| FR-D-20 | Every guarded demo realm's `Render()` shall show: state (green Active or red Paused), invariants with last result, meters as `used / limit`, latest trip with link to the autopsy. | M |
| FR-D-21 | The registry `Render()` dashboard shall be shown in the video as proof that the data lives on-chain; Mission Control is the main screen. | M |
| FR-D-22 | The README shall include a 15-line "protect your realm" quick-start (import, New, Invariant, Meter, Subscribe, Guard). | M |

---

## 9A. Functional requirements: immunity network (v1.2)

The v1.2 features live in a new companion realm, `r/<ns>/immunity`, and in the Medic. The registry is deployed and stays unchanged. The immunity realm reads it, and it adds exposures, advisories, quorum and a lean `IsBlocked` index.

**Gas.** Guards subscribe either to `registry.IsBlocked` (v1, as today) or to `immunity.IsBlocked` (v2). The v2 lookup touches only one small index object (FR-I-50), which is how NFR-01 gets met.

### 9A.1 Contact tracing: exposure scan

| ID | Requirement | Pri |
|---|---|---|
| FR-I-01 | After an autopsy is produced, and before it is attached (FR-I-14), the Medic shall run an exposure scan over every enrolled realm except the victim and lab realms. | S |
| FR-I-02 | The scan shall score each realm on four signals. **(a) Same pack:** it imports the pack whose rule was violated. **(b) Same imports:** it imports the package that holds the root cause. **(c) Pattern match:** the normalized source contains the root-cause pattern. The pattern is an AST shape that the Medic derives from the victim's vulnerable function, with identifiers and literals removed (the FR-R-16 normalization). **(d) Exposed surface:** it exports a function with the same parameter shape that reaches the same state mutation. | S |
| FR-I-03 | Candidates with signal (c), or (a) together with (d), shall be confirmed by an LLM pass. That pass sees the root cause, the candidate's comment-stripped source and a strict JSON schema: `{exposed, confidence, function, reason}`. Model output alone never flags a realm: at least one deterministic signal is required. | S |
| FR-I-04 | Confirmed exposures shall be written with `immunity.FlagExposure(realm, antibodyID, severity, commitment, ciphertext)` (see 9A.2). Severity is the antibody's severity, minus 1 when confidence is low. | S |
| FR-I-05 | The scan shall run in bounded time: at most 200 realms, at most 64 KB of source per realm, and 120 s in total. Realms not scanned shall be listed as `unscanned` in the scan report, never as "safe". | S |
| FR-I-06 | Owners shall be able to call `Acknowledge(realm, exposureID)`, `MarkFixed(realm, exposureID, fixTxHash)` or `Dismiss(realm, exposureID, reason)`. A dismissal counts against the reporter's precision metric (FR-I-42). | S |
| FR-I-07 | When an exposed realm is fixed, the Medic shall re-run the pattern match on the new source. If the pattern is still there, it shall reopen the exposure with the status `fix-unverified`. | C |
| FR-I-08 | A subscribed, exposed realm shall automatically get a stricter guard posture until it is fixed. If its Shield delegates to `immunity.Posture(realm)`, the Shield tightens: its meters shrink to the fraction the owner configured (default 50%). This is opt-in and never pauses on its own. | C |

### 9A.2 Private advisories and timed disclosure

| ID | Requirement | Pri |
|---|---|---|
| FR-I-10 | Exposure details shall never be published in plaintext before disclosure. The details are the function, the reason and the vaccine. The public record holds only: the realm, the exposure ID, the severity, the height, `commitment = sha256(details ‖ salt)` and `ciphertext`. | S |
| FR-I-11 | The ciphertext shall be ECIES (secp256k1, AES-256-GCM) to the realm owner's public key. The key is taken from any transaction the owner has signed on chain. If no public key can be found, the record says `owner-key-unknown`, and the owner can register one with `RegisterAdvisoryKey(cur, pubkey)`. | S |
| FR-I-12 | Mission Control shall decrypt advisories in the browser, using a signature-derived key flow through Adena, or a pasted key for gnokey users. The server never sees plaintext. If the wallet cannot provide decryption, the page shall say so and show the CLI command `antibody-advisory decrypt`. | C |
| FR-I-13 | Disclosure: the Medic shall publish the salt and plaintext with `Disclose(exposureID, details, salt)` at whichever comes first: (a) the owner marks the exposure fixed; (b) 7 days, or the owner-set window of up to 30 days. The registry shall check that the disclosed details match the commitment. | S |
| FR-I-14 | While any exposure from an attack is undisclosed, the public autopsy shall be **redacted**. It keeps the summary, the attacker, the violated rule and the verified facts, but withholds the attack steps and the vaccine. Redacted sections are added as an addendum when the last exposure is disclosed. | S |

### 9A.3 Verified vaccine

| ID | Requirement | Pri |
|---|---|---|
| FR-I-20 | The Medic's `suggested_fix` (FR-M-11) shall include, where possible, a vaccine: one `shield.Invariant(id, func() bool {...})` or one guard-wrapping change, at most 40 lines of Gno. | S |
| FR-I-21 | Verification: the Medic shall build a temporary module containing the victim source at the attack height, the attacker source (realm or MsgRun) and the vaccine. It shall run `gno test` with two filetests: **attack**, which must fail with `ANTIBODY:INVARIANT:<vaccine-id>` or `ANTIBODY:RATE`; and **benign**, a legitimate call generated from the victim's own tests or exported API, which must succeed. | S |
| FR-I-22 | The sandbox shall run with no network, a 60 s timeout, a 512 MB memory cap, and the pinned gno version (`gno version` is recorded). | S |
| FR-I-23 | The autopsy shall carry a `vaccine` block: the snippet, `verified: pass\|fail\|skipped`, the gno version, the sha256 of the test log, and which filetests passed. Only `pass` vaccines are offered as "verified" in Mission Control; the rest are labelled "unverified suggestion". | S |
| FR-I-24 | For each exposed realm (9A.1), the Medic shall also try the vaccine against that realm's source. The per-realm result goes into the encrypted advisory. | C |
| FR-I-25 | The Adopt page shall offer verified vaccines from disclosed autopsies as copyable snippets, with a link to the verification record. | C |

### 9A.4 Reporter quorum, provisional antibodies, appeals

| ID | Requirement | Pri |
|---|---|---|
| FR-I-30 | `immunity` shall keep its own record of each registry antibody's lifecycle: `provisional → confirmed → retired`. A provisional antibody blocks for at most `provisionalBlocks`, which the admin sets (default 600, about 1 h on Onyx). | S |
| FR-I-31 | `Confirm(cur, antibodyID)` by a reporter other than the publisher. The antibody becomes confirmed after `k` confirmations (admin-set; default k = 2, which counts the publisher), or immediately if the victim realm's owner confirms it. | S |
| FR-I-32 | Independent watchers shall verify before confirming. Each watcher re-reads the failed attack transaction from the chain and checks: the `ANTIBODY:` code; that the victim is enrolled; that the caller matches the antibody; and that the source hash matches. If any check fails, the watcher shall not confirm. | S |
| FR-I-33 | A blocked address may call `Appeal(cur, antibodyID, statement)` once per antibody; the statement is at most 512 bytes. The victim owner or the admin decides with `DecideAppeal(cur, appealID, grant, reason)`. Granting an appeal retires the antibody for that address only. | S |
| FR-I-34 | Every confirmation, appeal and decision shall be logged and shown in `Render()` and Mission Control. | S |
| FR-I-35 | Reporter reputation: published, confirmed, retired-as-false-positive, and appeals granted against them. Mission Control shows each reporter's precision. | S |
| FR-I-36 | The k-of-n set should include at least one watcher run by a party other than the team before mainnet (Retention plan, 18.4). | C |

### 9A.5 Herd-immunity metrics

| ID | Requirement | Pri |
|---|---|---|
| FR-I-40 | **Coverage:** subscribed realms out of enrolled realms, and the share of enrolled realms with at least one invariant. | S |
| FR-I-41 | **Time to immunity**, per incident: the attack block, then the antibody block, then the confirmation block. Show the median and p90 over the last 30 incidents. The value measured on Onyx on 10 Dec 2026 was 2 blocks (5.6 s). | S |
| FR-I-42 | **Effectiveness:** calls blocked per antibody (counted by watchers from failed transactions with `ANTIBODY:BLOCKED`), exposures fixed before exploitation, and reporter precision. | S |
| FR-I-43 | The dashboard shall show these as a "Herd immunity" panel. They shall also be in `immunity.StatsJSON()` and the `Render()` home page. | S |

### 9A.6 Lean immunity check (gas)

| ID | Requirement | Pri |
|---|---|---|
| FR-I-50 | `immunity.IsBlocked(addr, path, minSeverity)` shall read one index tree keyed by address or path. The tree holds only the maximum active severity and the expiry. It shall not load antibody records. | M (v2) |
| FR-I-51 | A `/v2` guard package should cache the result per (caller, block height) inside the Shield, so repeated guarded calls in one block do one lookup. | S (v2) |
| FR-I-52 | Target: NFR-01, at most 20% overhead on the T-40 withdraw. Today the overhead is +224.6%, of which about 4.2M gas is the registry lookup. | M (v2) |

### 9A.7 Further extensions (C, first to cut)

| ID | Extension |
|---|---|
| FR-I-60 | **Behavioural fingerprint.** Record which victim functions were called, which rule broke, and the argument shapes. Rewritten exploits with the same behaviour are flagged `suspected`: a warning only, with blocking opt-in. |
| FR-I-61 | **Canary realms.** Publicly labelled TEST ONLY decoys holding small value. An attack on one gives early warning. |
| FR-I-62 | **Agent and wallet pre-check.** Expose `IsBlocked`, exposure posture and quarantine through gnomcp and a read API, so AI agents and wallets warn users before they sign. |
| FR-I-63 | **`.spec.gno` adapter.** Load invariants written for static verification (gnolang/gno #6588) as runtime checks. |

---

## 10. Functional requirements: Mission Control (Next.js web app)

Mission Control is the product surface judges and users see. It reads public chain data, listens to the watcher's event stream, and lets visitors sign their own transactions with Adena. It holds no keys and no database.

### 10.1 Architecture and data

| ID | Requirement | Pri |
|---|---|---|
| FR-F-01 | The app shall be built with Next.js 15 (App Router), TypeScript in strict mode and Tailwind CSS, in `web/` of the monorepo, and deployed to Vercel. | M |
| FR-F-02 | A typed client `web/lib/gno.ts` shall wrap RPC queries: `vm/qeval` for the JSON getters (FR-R-35, FR-G-26), `vm/qrender` for raw `Render()` output, `vm/qfile` for source, and block height. Network settings (chain-id, RPC, indexer, registry and realm paths) shall come from environment variables, with one preset per network (gnodev, onyx). | M |
| FR-F-03 | List and detail pages shall render on the server (React Server Components) with revalidation every 5 s, then refresh on the client when a new block or watcher event arrives. | M |
| FR-F-04 | A client hook `useLiveFeed()` shall subscribe to the watcher's SSE stream (FR-W-35), reconnect with backoff, and expose events to the UI. | M |
| FR-F-05 | If the watcher stream is unreachable, the app shall show a "live feed offline" notice and fall back to polling the registry every block; all chain data shall stay correct. | M |
| FR-F-06 | Shared types in `web/lib/types.ts` shall mirror Section 11.4 exactly; the JSON getters' output is validated with a schema (e.g. zod) before use. | M |

### 10.2 Pages

| ID | Page | Requirement | Pri |
|---|---|---|---|
| FR-F-10 | `/` Mission control | Live block height; counters (protected realms, active antibodies, trips 24 h, blocked calls); realm cards with green Active / red Paused state; live feed panel; latest antibodies; link to the on-chain `Render()` dashboard. | M |
| FR-F-11 | `/realms/[path]` | One realm: state, invariants with last result, meters as used/limit bars, trip history, blocked-call count, link to source on gnoweb. | S |
| FR-F-12 | `/antibodies` | Table of antibodies: caller, realm path, severity, victim, status, sandbox flag, expiry, autopsy link; filter by status. | M |
| FR-F-13 | `/autopsy/[id]` | Renders the autopsy Markdown with the "AI-generated" label, model and prompt version, a visually separate "Verified on-chain facts" panel, and links to attacker source, failed tx (GnoScan), victim and antibody. | M |
| FR-F-14 | `/lab` Attack Lab | See 10.3. | M |
| FR-F-15 | `/adopt` | The 15-line quick-start with copy buttons, the address-based import path pre-filled, and steps to enrol a realm. | M |
| FR-F-16 | `/about` | What Antibody is, the four acts, architecture diagram, threat model summary, links to repo, video and on-chain pages. | S |

### 10.3 Attack Lab

| ID | Requirement | Pri |
|---|---|---|
| FR-F-20 | The Lab shall detect Adena, prompt the visitor to connect and switch to `onyx-1`, and link to the faucet if the balance is below the amount the attack needs. | M |
| FR-F-21 | The Lab shall guide the visitor through four steps, each one Adena-signed `MsgCall` from the visitor's own wallet: (1) attack Lab Vault through the exploit realm, (2) watch the revert with its `ANTIBODY:INVARIANT` message, (3) watch the trip and the sandbox antibody arrive on the live feed, (4) retry against Lab Lend and see `ANTIBODY:BLOCKED`, then open the autopsy. | M |
| FR-F-22 | Every step shall show the transaction hash (linked to GnoScan), the block height and the time elapsed since the attack block. | M |
| FR-F-23 | The Lab shall show the lab realm's current state; when it is Paused from another visitor's run, it shall show the blocks remaining until reset (FR-W-36) and let the visitor read the latest autopsy meanwhile. | M |
| FR-F-24 | The Lab shall tell the visitor that their address is blocked on lab realms until the sandbox antibody expires (FR-R-18), and show the expiry height. | M |
| FR-F-25 | The Lab shall state "TEST ONLY: intentionally vulnerable lab realms" and target only lab realms; it shall never offer the recorded-demo realms or any other path. | M |

### 10.4 Owner actions

| ID | Requirement | Pri |
|---|---|---|
| FR-F-30 | When the connected address owns a protected realm, the realm page shall offer Unpause (FR-G-04) as an Adena-signed call. | S |
| FR-F-31 | When the connected address owns the victim realm, the antibody page shall offer Retire with a reason (FR-R-15) and Ignore locally (FR-G-33). | C |
| FR-F-32 | `/adopt` may offer an Enroll form (FR-R-01) for a realm the connected address owns. | C |

### 10.5 Quality

| ID | Requirement | Pri |
|---|---|---|
| FR-F-40 | Autopsy Markdown and any on-chain text shall be rendered with raw HTML disabled and links restricted to http(s), because autopsies quote attacker-controlled source (TH-14). | M |
| FR-F-41 | The app shall hold no private keys or API keys; the only secret-free configuration is public endpoints and paths (C-10). | M |
| FR-F-42 | The app shall work at 375 px width and meet WCAG AA contrast; Active/Paused states shall not rely on colour alone (icon and text label). | M |
| FR-F-43 | The app's name, logo and domain shall follow C-9. | M |

---

## 11. Data model and interface specification

Signatures below are the target API. Interrealm syntax (`cur realm`, `cross`) follows the current Gno spec and must be checked against the toolchain version on day 1. **Superseded in part by Appendix C.3:** every Shield method that needs the caller takes `(_ int, rlm realm, ...)`, and `BlockCheck` takes `minSeverity`.

### 11.1 Guard package API (`p/<ns>/antibody`)

```go
package antibody

type State int // Active, Paused, Retired

type Options struct {
    Owner    address
    Guardian address
    Name     string
}

func New(opts Options) *Shield

func (s *Shield) Guard(fn func())
func (s *Shield) Invariant(id string, check func() bool)
func (s *Shield) Meter(id string, windowBlocks, limit int64) *Meter
func (m *Meter) Add(amount int64)
func (s *Shield) Subscribe(registryPath string, minSeverity int)
func (s *Shield) Trip(reason string)        // owner or guardian
func (s *Shield) Unpause()                  // owner only
func (s *Shield) SetGuardian(a address)
func (s *Shield) Ignore(antibodyID string)  // local false-positive override
func (s *Shield) Status() Status
func (s *Shield) StatusJSON() string        // for Mission Control
func (s *Shield) Banner() string            // Markdown for Render()
```

### 11.2 Adoption example (Vault A)

```go
package vaulta

import "gno.land/p/<ns>/antibody"
import "gno.land/p/<ns>/antibody/packs/vault"

var shield = antibody.New(antibody.Options{Owner: owner, Guardian: watcher, Name: "Vault A"})
var withdrawMeter = shield.Meter("withdraw-10blk", 10, 5_000_000_000) // 5,000 GNOT per 10 blocks

func init() {
    vault.Register(shield, &totalAssets, &totalShares)
    shield.Subscribe("gno.land/r/<ns>/registry", 1)
}

func Withdraw(cur realm, shares int64) {
    shield.Guard(func() {
        amount := sharesToAmount(shares)
        withdrawMeter.Add(amount)
        // ... existing withdraw logic ...
    })
}

func Trip(cur realm, reason string) { shield.Trip(reason) }
func Unpause(cur realm)             { shield.Unpause() }
func StatusJSON() string            { return shield.StatusJSON() }
func Render(path string) string     { return shield.Banner() + renderVault() }
```

### 11.3 Registry realm API (`r/<ns>/registry`)

| Function | Caller | Effect |
|---|---|---|
| `Enroll(cur, realmPath, name)` | realm owner | Adds a protected realm |
| `SetLab(cur, realmPath, isLab)` | admin | Marks a realm as a lab realm |
| `AddReporter(cur, addr)` / `RemoveReporter(cur, addr)` | admin | Manages watcher keys |
| `Publish(cur, callerAddr, callerPath, sourceHash, victim, ruleID, severity, txHash) string` | reporter | Creates an antibody, returns ID |
| `Retire(cur, antibodyID, reason)` | victim owner or admin | Retires an antibody |
| `LogTrip(cur, victim, ruleID, txHash, height)` | reporter | Appends trip history |
| `AttachAutopsy(cur, antibodyID, markdown)` | reporter (Medic) | Stores the autopsy |
| `IsBlocked(addr, path) (bool, string)` | anyone, read-only | Lookup used by Shields |
| `GetAntibody(id)`, `ListAntibodies(page)`, `ListTrips(page)` | anyone, read-only | Data for tools |
| `StatsJSON()`, `RealmsJSON()`, `ListAntibodiesJSON(page)`, `GetAntibodyJSON(id)`, `ListTripsJSON(page)`, `GetAutopsyJSON(id)` | anyone, read-only | Data for Mission Control |
| `Render(path)` | gnoweb | On-chain dashboard pages |

### 11.3a Immunity realm API (`r/<ns>/immunity`, v1.2, proposed)

| Function | Caller | Effect |
|---|---|---|
| `FlagExposure(cur, realm, antibodyID, severity, commitment, ciphertext) string` | reporter | Records an exposure; returns its ID |
| `Acknowledge` / `MarkFixed(…, fixTxHash)` / `Dismiss(…, reason)` | realm owner | Exposure lifecycle |
| `Disclose(cur, exposureID, details, salt)` | reporter | Reveals details; panics if sha256 does not match the commitment |
| `RegisterAdvisoryKey(cur, pubkey)` | any address | Public key used for advisories |
| `Confirm(cur, antibodyID)` | reporter (not the publisher) | Quorum vote |
| `Appeal(cur, antibodyID, statement)` / `DecideAppeal(cur, appealID, grant, reason)` | blocked address / owner or admin | Appeals |
| `SetQuorum(cur, k, provisionalBlocks)` | admin | Trust parameters |
| `IsBlocked(addr, path, minSeverity) (bool, string)` | anyone | Lean lookup (FR-I-50) |
| `Posture(realm) int` | anyone | 100, or the tightened meter percent while exposed |
| `StatsJSON()`, `ExposuresJSON(page)`, `AppealsJSON(page)`, `ReportersJSON()` | anyone | Data for Mission Control |

Data model additions:
- `Exposure{id, realm, antibodyID, severity, commitment, ciphertext, status(open|acknowledged|fixed|dismissed|fix-unverified), disclosedDetails, createdAt, disclosedAt}`
- `Confirmation{antibodyID, reporter, height}`
- `Appeal{id, antibodyID, addr, statement, status, decidedBy, reason}`
- `Index{key → maxSeverity, expiresAt}`

### 11.4 Registry data model

| Record | Fields | Storage |
|---|---|---|
| ProtectedRealm | path, name, owner, enrolledAt, status, lab, lastTripID | avl.Tree keyed by path |
| Antibody | id, callerAddr, callerPath, sourceHash, victim, ruleID, severity (1–3), status, sandbox, expiresAt, reporter, txHash, createdAt, autopsyID | avl.Tree by id + index trees by callerAddr and callerPath |
| Trip | id, victim, ruleID, txHash, height, reporter | avl.Tree keyed by zero-padded sequence (newest-first iteration) |
| Autopsy | id, antibodyID, markdown, model, promptVersion, createdAt, addenda[] | avl.Tree by id |
| Reporter | addr, addedAt, published, retired | avl.Tree by addr |

JSON getters use the same field names in camelCase and wrap results as `{"height": <int>, "data": ...}`.

### 11.5 Off-chain interfaces

| Interface | Format |
|---|---|
| Rejection message | `ANTIBODY:<CODE>:<ruleID>:<detail>` in the panic string |
| Event (when emitted) | type `AntibodyReject`, attributes `code`, `rule`, `caller`, `callerPath`, `height` |
| Watcher → Medic job | JSON `{antibodyID, victim, ruleID, txHash, callerPath, msgType}` over local HTTP POST `/jobs` |
| Medic → LLM | Versioned prompt template; strict JSON response schema (FR-M-11) |
| Watcher → Mission Control | SSE `GET /events`; each message `{type, realm, ruleID, caller, txHash, height, antibodyID?, autopsyID?, ts}` |
| Mission Control → chain (read) | RPC `abci_query` paths `vm/qeval`, `vm/qrender`, `vm/qfile`; WebSocket for new blocks |
| Mission Control → chain (write) | Adena `DoContract` with `MsgCall`, signed by the visitor |
| Watcher config | YAML (FR-W-30) |
| Logs | JSON lines on stdout |

---

## 12. Non-functional requirements

| ID | Category | Requirement | Measure |
|---|---|---|---|
| NFR-01 | Performance (gas) | Guard overhead per call with 3 invariants, 1 meter and 1 subscription stays small relative to the call itself | Measured in T-40; target ≤ 20% extra gas on the Vault A withdraw |
| NFR-02 | Performance (latency) | Attack block to victim paused | ≤ 2 blocks (FR-W-22) |
| NFR-03 | Performance (latency) | Attack block to antibody active in registry | ≤ 3 blocks |
| NFR-04 | Performance (latency) | Antibody to autopsy on-chain | ≤ 60 s p90 (FR-M-21) |
| NFR-05 | Correctness | Zero false negatives on the seeded demo exploits; zero false positives across 200 random legitimate calls in the test suite | T-20, T-21 |
| NFR-06 | Determinism | All on-chain code deterministic; no reliance on wall-clock beyond block height and time | Code review |
| NFR-07 | Safety | Antibody never moves or freezes user funds; it only rejects calls and pauses | Code review + T-14 |
| NFR-08 | Availability | If the watcher is down, guards still revert attacks on-chain; only trips and antibodies are delayed; Mission Control still shows chain data | T-33, T-54 |
| NFR-09 | Usability | Adoption in ≤ 15 lines of code per realm (FR-D-22) | README check |
| NFR-10 | Usability | Every rejection message is human-readable on gnoweb, in gnokey output and in Mission Control | T-12 |
| NFR-11 | Maintainability | Package API documented with Go doc comments; each file ≤ 400 lines; packs isolated in sub-packages | Review |
| NFR-12 | Test coverage | Every Must requirement has at least one automated test (`gno test`, `go test`, or web tests) | Traceability matrix |
| NFR-13 | Portability | Watcher and Medic build as static binaries for linux/amd64 and darwin/arm64 | CI build |
| NFR-14 | Transparency | All realm code, prompt templates, watcher policies and web app code are public in the repo | Repo check |
| NFR-15 | Privacy | Medic sends only public chain data to the LLM; the web app sets no tracking cookies | FR-M-13 review |
| NFR-16 | Licence | Apache-2.0, matching the Gno ecosystem | LICENSE file |
| NFR-17 | Web performance | Mission Control home page LCP ≤ 2.5 s on a mid-range laptop over broadband | Lighthouse in T-50 |
| NFR-18 | Web liveness | A new watcher event appears in Mission Control within 2 s of the watcher logging it | T-51 |
| NFR-19 | Judge path | A fresh visitor completes the Attack Lab, including faucet funding, in ≤ 3 minutes | T-52 |

---

## 13. Security and threat model of Antibody itself

A security product that can be abused is worse than none. Every threat below has a mitigation and a test.

| ID | Threat | Impact | Mitigation | Test |
|---|---|---|---|---|
| TH-01 | Calling realm uses `recover()` to swallow the guard's panic and keep the stolen state | Guard bypassed entirely | Rely on Gno's rule that a panic across a realm boundary aborts the transaction; verify first (A-1). Fallback: guard sets a "tainted" flag checked by every later call in the tx | T-01 |
| TH-02 | Compromised watcher key publishes antibodies against innocent users (griefing / censorship) | Legit users blocked across all subscribers | Evidence required (failed tx hash, enrolled victim); per-reporter false-positive counter; victim owner or admin can retire; local `Ignore` per realm; antibody expiry; reporter removal by admin | T-15, T-16 |
| TH-03 | Compromised guardian key trips realms repeatedly (liveness attack) | Protocol downtime | Guardian can only pause, never unpause or move funds; owner can rotate guardian; trips logged publicly | T-14 |
| TH-04 | Attacker redeploys the same exploit under a new realm path and address | Herd immunity evaded | Source-structure hash match (FR-R-16); invariants still revert on the victim; meters cap damage per window | T-22 |
| TH-05 | Attacker splits a drain into many small calls under each threshold | Slow drain | Rolling-window meters (FR-G-22) aggregate across calls and callers | T-21 |
| TH-06 | Malicious invariant code in a realm (e.g. always true) | False sense of security | Invariants are public source; dashboard shows each invariant's code link; packs are reviewed and tested | Review |
| TH-07 | Registry DoS: flooding with antibodies or autopsies to raise lookup gas | Higher gas for subscribers | Only reporters can write; O(1) indexed lookups; autopsy size cap | T-34 |
| TH-08 | Prompt injection: attacker writes comments in exploit source telling the LLM to report "benign" | Misleading autopsy | Medic strips comments before analysis; report includes verified on-chain facts separately from model output; "AI-generated" label; model output never triggers actions | T-25 |
| TH-09 | Registry admin abuse | Central point of trust | Admin role transferable to a DAO (FR-R-03); every admin action logged in `Render()` | Review |
| TH-10 | Pausing a protocol cascades to integrators (liquidations elsewhere) | Collateral damage | Pause blocks only guarded mutating calls; owner chooses which functions are guarded (e.g. keep repay/withdraw-own open) | Design review |
| TH-11 | Front-running: attacker lands the full exploit in one transaction before any trip | First attack not stopped by the watcher | By design the on-chain guard, not the watcher, stops the first attack; the watcher only prevents retries | T-20 |
| TH-12 | The exploit realm is reused against third-party realms, or is judged "malicious code" under the rules | Harm to others; disqualification | Hard-coded target allowlist of our own realms (FR-D-13); "TEST ONLY" labels in source, `Render()`, UI and README (FR-D-16); README section explaining the exploit's purpose and limits | T-55 |
| TH-13 | Lab abuse: a visitor keeps lab realms paused, or many visitors raise lab antibodies | Lab unusable; registry noise | Lab realms separate from demo realms (FR-D-17); automatic reset (FR-W-36); sandbox antibodies expire (FR-R-18) and are flagged; lab autopsies reuse by source hash (FR-M-17) | T-56 |
| TH-14 | Stored XSS: attacker-controlled source quoted in an autopsy injects script into Mission Control | Visitor wallet phishing | Markdown rendered with raw HTML disabled and http(s)-only links (FR-F-40); strict Content-Security-Policy; Adena prompts show every call before signing | T-53 |
| TH-15 | Watcher HTTP endpoints abused | Information leak or forced resets | `/events` is read-only and carries only public data; CORS limited to web origins; `/lab/reset` rate-limited and affects lab realms only | Review |
| TH-16 | Lab-owner key compromise | Lab realms unpaused or reconfigured | The key owns only lab realms, which hold no real value; it cannot touch demo realms, the registry or the guardian role | Review |

| TH-17 | Exposure flag itself tips off attackers ("realm X is weak") | Targeted attack on an exposed realm before it is fixed | Details are encrypted (FR-I-10, FR-I-11); the autopsy is redacted until disclosure (FR-I-14); the exposed realm already blocks the original attacker; the optional tighter posture (FR-I-08); disclosure is timed | T-64, T-65 |
| TH-18 | False exposure flags harm a project's reputation | Unfair "vulnerable" label | A deterministic signal is required (FR-I-03); confidence is shown; owners can dismiss with a reason; reporter precision is public (FR-I-35) | T-61 |
| TH-19 | Colluding reporters confirm a false antibody | Innocent address blocked network-wide | Independent re-verification from chain data (FR-I-32); provisional expiry; appeals (FR-I-33); reporter removal; per-realm `Ignore` | T-68, T-69 |
| TH-20 | Vaccine sandbox escape, or a resource bomb in attacker source | Medic host compromised | No network, timeouts, memory cap, non-root container; attacker code runs only in the gno VM of `gno test` | T-67 |

**Trust summary.** On-chain protection (invariants, meters, pause check) is trustless: it needs no watcher. Cross-realm immunity and autopsies depend on reporter keys, which are scoped, logged, revocable and overridable per realm. Mission Control is a read-only view plus visitor-signed calls; it holds no trust.

---

## 14. Verification: test plan and acceptance criteria

Tests run on four levels: `gno test` for realms and packages (filetests where useful), `go test` for watcher and medic, web tests (Vitest for units, Playwright for pages), and an end-to-end script on gnodev and then on Onyx.

### 14.1 Foundational tests (day 1, gate for the whole project)

| ID | Test | Pass condition |
|---|---|---|
| T-01 | A malicious realm calls a guarded function inside `defer recover()` and continues | The whole transaction aborts; no state change persists |
| T-02 | Guard panics after `fn` modified state | All of `fn`'s state changes are reverted |
| T-03 | Failed tx with `ANTIBODY:` panic is visible to an off-chain reader | Error string retrievable via RPC/indexer with code and rule ID intact |
| T-04 | Deploy a package and a realm under `gno.land/{p,r}/<ns>/` on Onyx, and import the package from the realm | Both deploy; import resolves; a deploy to a non-address path is rejected |
| T-05 | Call a JSON-returning read function through `vm/qeval` from Node | JSON string returned intact and parseable |

### 14.2 Package and registry unit tests

| ID | Covers | Pass condition |
|---|---|---|
| T-10 | FR-G-02..04 | State transitions follow the matrix; guardian cannot unpause |
| T-11 | FR-G-10, 21 | Invariant failure rejects with INVARIANT and the right rule ID |
| T-12 | FR-G-11, NFR-10 | Every rejection code produces the documented message format |
| T-13 | FR-G-22, 23 | Meter rejects when the window sum exceeds the limit; old buckets expire |
| T-14 | FR-G-03, TH-03, NFR-07 | Trip never changes balances; only owner unpauses |
| T-15 | FR-R-10, 11, TH-02 | Non-reporter publish fails; publish without enrolled victim fails |
| T-16 | FR-R-15, FR-G-33 | Retired or locally ignored antibodies stop blocking |
| T-17 | FR-R-14, FR-R-18 | Expired antibody returns false from `IsBlocked`; lab antibodies always carry an expiry ≤ `labMaxExpiry` |
| T-18 | FR-D-01..03 | Each pack passes on correct code and fails on its seeded bug |
| T-19 | FR-R-35, 36, FR-G-26 | Every JSON getter returns valid JSON matching the schema, with the height field |

### 14.3 Attack scenario tests

| ID | Scenario | Pass condition |
|---|---|---|
| T-20 | Exploit vs Vault A-unguarded, then vs Vault A | Unguarded drained; guarded call reverts with INVARIANT, balance unchanged |
| T-21 | 50 small withdrawals under single-call checks | Meter trips with RATE before cumulative loss exceeds the limit; 200 legit calls pass |
| T-22 | Same exploit redeployed at a new path | Source-hash antibody blocks it (S requirement) |
| T-23 | Exploit vs Vault B after antibody published | Rejected with BLOCKED before `fn` runs |
| T-24 | MsgRun variant | Detected, antibody by address, autopsy contains the MsgRun source |
| T-25 | Exploit source with prompt-injection comments | Autopsy still names the true root cause; verified facts section correct |

### 14.4 Service and end-to-end tests

| ID | Test | Pass condition |
|---|---|---|
| T-30 | Full loop on gnodev | Trip ≤ 2 blocks, antibody ≤ 3 blocks, autopsy ≤ 60 s |
| T-31 | Watcher restart mid-run | No missed or duplicate actions (cursor) |
| T-32 | Duplicate signals | Exactly one trip and one antibody (idempotency) |
| T-33 | Watcher offline during attack | Attack still reverts on-chain |
| T-34 | 1,000 antibodies in registry | `IsBlocked` gas unchanged within 5% |
| T-35 | Full loop on Onyx (`onyx-1`) | Same as T-30; recorded for the video |
| T-40 | Gas benchmark | NFR-01 met; numbers published in README |

### 14.5 Web app and lab tests

| ID | Test | Pass condition |
|---|---|---|
| T-50 | Every page renders against gnodev with seeded data (Playwright); Lighthouse on `/` | No errors; data matches registry; LCP ≤ 2.5 s |
| T-51 | Watcher emits an event | It appears in the live feed within 2 s; reconnects after the stream drops |
| T-52 | Fresh Adena wallet on Onyx runs the full Attack Lab (manual, timed) | All four steps succeed with tx links; total ≤ 3 minutes including faucet |
| T-53 | Autopsy containing `<script>`, `<img onerror>` and `javascript:` links | Nothing executes; links neutralised |
| T-54 | Watcher stopped while the app is open | "Live feed offline" notice; chain data keeps updating by polling |
| T-55 | Exploit realm called with a non-allowlisted target | Panics with "TEST ONLY: target not allowlisted"; no call is made |
| T-56 | Lab realm tripped | Unpaused automatically after the configured blocks; sandbox antibody expires on schedule |

### 14.7 Immunity network tests (v1.2)

| ID | Test | Pass condition |
|---|---|---|
| T-60 | Two enrolled realms: one that copies the victim's vulnerable pattern under renamed identifiers, and one with the bug fixed | The copy is flagged `exposed`; the fixed one is not; the victim and lab realms are skipped |
| T-61 | A realm whose only match is the LLM pass, with no deterministic signal | Not flagged |
| T-62 | 250 enrolled realms | 200 scanned and the rest listed `unscanned`; finishes within 120 s |
| T-63 | Owner marks an exposure fixed, and the new source still contains the pattern | Reopened as `fix-unverified` |
| T-64 | Exposure record on chain | Only the commitment and ciphertext are public; the owner's key decrypts the details; a wrong key fails |
| T-65 | Autopsy while an exposure is undisclosed | Attack steps and the vaccine are withheld; they are added as an addendum after `Disclose`; `Disclose` with a wrong salt panics |
| T-66 | Vaccine for the abtestvault attack | Attack filetest fails with the vaccine's INVARIANT; benign filetest passes; `verified: pass` is recorded with the log hash |
| T-67 | Attacker source with an infinite loop or a large allocation | The sandbox times out or hits its cap; `verified: skipped`, with the reason; the Medic keeps running |
| T-68 | Provisional antibody with k = 2 and only the publisher | Blocks until `provisionalBlocks`, then stops blocking; a second independent confirmation makes it permanent |
| T-69 | Second watcher sees a mismatched source hash | Refuses to confirm, and logs the reason |
| T-70 | Appeal granted | The appellant is no longer blocked; other addresses on the same antibody still are |
| T-71 | v2 guard subscribed to `immunity.IsBlocked` | T-40 overhead ≤ 20% (NFR-01) |

### 14.6 Acceptance criteria for submission

- [ ] T-01 to T-05 pass, or the fallback design for TH-01 is implemented and tested
- [ ] All Must tests pass on gnodev; T-35 and T-52 pass on Onyx
- [ ] Demo video recorded from a T-35 run, no edits to timings
- [ ] README quick-start verified by adopting Antibody into Vault B from scratch
- [ ] Mission Control live on Vercel against Onyx; watcher and Medic reachable from it

---

## 15. Demo script (90-second video)

The video is the product for judges: four acts, one continuous Onyx run, a split screen with the attacker's terminal on the left and Mission Control on the right.

| Time | Act | On screen | Voice-over |
|---|---|---|---|
| 0:00–0:10 | Hook | Unguarded Vault A drained to 0 in one command | "This is how most exploits end: drained in one transaction, paused an hour later." |
| 0:10–0:30 | 1. Block | Same exploit vs guarded Vault A; terminal shows `ANTIBODY:INVARIANT:vault-solvency`; balance unchanged | "With Antibody, the realm checks its own invariants after every call. The attack simply reverts." |
| 0:30–0:45 | 2. Immunize | Mission Control live feed: signal → Trip → Publish; Vault A card flips to red Paused; new antibody row | "Within two blocks, the watcher pauses Vault A and publishes the attacker's fingerprint to the shared registry." |
| 0:45–1:00 | 3. Herd immunity | Attacker retargets Vault B, a different team's protocol; rejected with `ANTIBODY:BLOCKED` | "Vault B was never attacked. It is already immune." |
| 1:00–1:12 | 4. Autopsy | Autopsy page in Mission Control: summary, attack steps, root cause, suggested fix; cut for 3 s to the same autopsy on gnoweb via `Render()` | "On other chains, attack code is bytecode and the post-mortem takes days. On Gno, code is source, so the realm reads its attacker, and the report lives on-chain." |
| 1:12–1:22 | 5. Contact tracing | Vault C, a third team's realm that was never attacked and uses the same pack, shows "Exposure advisory (encrypted)". The owner decrypts it in Mission Control and sees the matched function and a **verified** vaccine with a green "attack replay: reverted" badge | "And then Antibody does what no security tool does: it finds everyone else with the same bug, tells them privately, and hands them a fix that is proven against the real attack." |
| 1:22–1:30 | Close | Attack Lab URL, README quick-start (15 lines), repo URL | "Try the attack yourself. Then protect your realm with one import. Antibody: an immune system for Gno.land." |

**Recording rules.**

- Record a real T-35 run; no edited timings. Show the block height on screen so the latency claim is visible.
- Pre-fund accounts and pre-deploy realms; the recording starts at the hook.
- Keep a backup recording from gnodev in case Onyx is congested on recording day.
- Burn in captions; many judges watch muted.

---

## 16. Delivery plan, milestones and cut lines

The build runs eight days from 9 Dec on two parallel tracks, records the video on 17 Dec, and submits on the evening of 17 Dec, a night ahead of the 18 Dec 01:00 UTC (06:30 IST) deadline. Day 1 is a hard gate: if T-01 to T-05 fail, switch to the matching fallback before writing anything else.

| Phase | Date | Track A: Gno and Go | Track F: Mission Control |
|---|---|---|---|
| 0. Gate | 9 Dec | T-01 to T-05; toolchain pinned; `deploy.sh` with namespace substitution; competitor repos (Crucible, Bastion, Cartograph) reviewed | Next.js scaffold; shared types from 11.4; mission-control layout on mock data |
| 1. Guard | 9–10 Dec | `p/<ns>/antibody` FR-G Must items; T-10 to T-14 | Design system, realm cards, meter bars, block-height ticker |
| 2. Registry | 11 Dec | `r/<ns>/registry` with `Render()` and JSON getters; T-15 to T-17, T-19 | `lib/gno.ts` RPC client against gnodev |
| 3. Demo kit | 12 Dec | Packs; Vault A, A-unguarded, Vault B (second key), allowlisted exploit, lab realms; T-18, T-20, T-23, T-55 | `/`, `/antibodies`, `/realms/[path]` on live gnodev data |
| 4. Watcher | 13–14 Dec | FR-W Must items, SSE `/events`, lab reset; T-30 to T-32, T-56 | Live feed panel and state animations; T-51, T-54 |
| 5. Medic | 15 Dec | FR-M Must items; T-24, T-25 | `/autopsy/[id]`, `/lab` with Adena, `/adopt`; T-53 |
| 6. Onyx | 16 Dec | Full Onyx deploy; T-35; T-40 gas numbers in README; services hosted | Vercel deploy against Onyx; T-50, T-52 |
| 7. Ship | 17 Dec | README, DoraHacks page, submission | Video recorded from Mission Control; submitted |

### Definition of done per milestone

| Milestone | Done when |
|---|---|
| Gate (9 Dec) | T-01 to T-05 pass on gnodev and Onyx; toolchain pinned; web scaffold builds |
| Guard (10 Dec) | FR-G Must items pass T-10 to T-14 |
| Registry (11 Dec) | FR-R Must items pass T-15 to T-17 and T-19; `Render()` dashboard renders; web client reads JSON getters |
| Demo kit (12 Dec) | All demo and lab realms deployed on gnodev; T-18, T-20, T-23, T-55 pass; core pages show live data |
| Watcher (14 Dec) | T-30 latency met for trip and antibody; T-31, T-32, T-51, T-56 pass |
| Medic (15 Dec) | Autopsy on-chain in ≤ 60 s; T-24, T-25, T-53 pass; Attack Lab works on gnodev |
| Onyx run (16 Dec) | T-35 and T-52 pass on `onyx-1`; gas numbers (T-40) in README; web app live on Vercel |
| Ship (17 Dec) | Video, README, DoraHacks page complete; submitted |

### Cut lines, in order, if behind schedule

1. FR-M-15 and FR-R-16 source-structure hash matching (keep address and realm-path antibodies)
2. FR-D-03 escrow pack and FR-D-04 AMM pack
3. FR-W-12 simulation before acting, and FR-D-15 MsgRun variant
4. FR-F-11 and FR-R-33 per-realm detail pages
5. FR-F-30..32 owner actions in the web app (gnokey commands in the README instead)
6. LLM analysis itself, replaced by the rule-based autopsy template (FR-M-12 fallback)

**Never cut:** the guard, meters, registry, watcher trip-and-publish, Vault B herd rejection, Mission Control home with the live feed, the Attack Lab, and the four-act video.

---

## 17. Risks and open questions

| ID | Risk | Likelihood | Impact | Mitigation / fallback |
|---|---|---|---|---|
| R-1 | A-1 false: callers can recover the guard's panic | Low | Critical | Test T-01 on day 1. Fallback: per-tx taint flag plus guarding at every entry point; reframe demo around meters and pause |
| R-2 | Failed-tx error strings not exposed by indexer/RPC | Medium | High | Test T-03 day 1. Fallback: watcher simulates recent calls, or the guard writes a rejection counter in a separate non-reverting path if Gno offers one |
| R-3 | Interrealm API differs from the spec used here | Medium | Medium | Pin toolchain version day 1; adjust signatures; keep the API surface small |
| R-4 | Testnet congestion or reset near the deadline | Medium | High | Record backup on gnodev; redeploy script is one command (FR-D-14); web app switches network by env preset |
| R-5 | LLM latency or outage during recording | Medium | Medium | Rule-based fallback report (FR-M-12); pre-warm the model; cache the demo autopsy as a backup |
| R-6 | Gas overhead too high for real adoption | Low | Medium | O(1) invariants; measure T-40; publish numbers honestly |
| R-7 | A competitor ships similar runtime defence | Low | Medium | Read Crucible, Bastion, Cartograph repos day 1; lean on herd immunity, autopsy and the Attack Lab, which no listed entry has |
| R-8 | Judges see "attack tool" rather than defence | Low | High | Exploit is minimal and allowlisted to our own clearly labelled realms; emphasis on defence |
| R-9 | Scope overrun with 1–2 people, now with a frontend track | High | High | Strict cut lines (Section 16); Must items only until day 6; frontend built against fixed types from day 1 |
| R-10 | Exploit realm treated as "malicious code" under the rules | Low | Critical | FR-D-13 allowlist, TH-12 labels, README explanation; T-55 |
| R-11 | Address-namespace paths break imports or the 15-line quick-start | Medium | Medium | T-04 on day 1; `deploy.sh` substitutes `<ns>` in sources and `gnomod.toml`; quick-start shows the real path |
| R-12 | Adena on `onyx-1` adds friction for judges (network switch, faucet) | Medium | Medium | Guided connect and network switch in the Lab (FR-F-20); faucet link; read-only views work without a wallet; video covers the full loop anyway |
| R-13 | Watcher/Medic host unreachable from Vercel (CORS, sleep, TLS) | Medium | High | Host on an always-on instance with HTTPS; CORS from config; FR-F-05 polling fallback |

### Open questions

- [x] ~~Exact chain ID, RPC and indexer endpoints~~ Resolved: Onyx `onyx-1`, see 3.4.
- [x] ~~Prize pool~~ Resolved: US$40,000 paid in GNOT: US$10,000 upfront across 16 projects plus up to US$30,000 in Builder Retention Prizes.
- [ ] Does gnokey simulate (`-simulate only`) return the panic string for a failing call? Needed for FR-W-12.
- [x] ~~Which gnoweb URL serves Onyx realms~~ Resolved: `https://onyx.testnets.gno.land` (verified 9 Dec; used by Crucible, Cartograph, KilnSwitch).
- [ ] Does Adena list `onyx-1` by default, or must the Lab add it as a custom network?
- [ ] Team size and roles: who owns Gno code, who owns Go services, who owns the web app, who records the video.
- [ ] Should the registry admin be handed to a multisig before submission for credibility?

---

## 18. Hackathon submission checklist and judging map

### 18.1 Required by the rules

- [ ] Live deployment on the Gno.land testnet (Onyx) with deployment links: registry, Vault A, Vault A-unguarded, Vault B, exploit realm, lab realms (gnoweb and GnoScan links)
- [ ] Genuine Gno component: `p/<ns>/antibody`, packs, `r/<ns>/registry` and demo realms
- [ ] Public GitHub repo with Apache-2.0 licence
- [ ] README: what it is, why it matters, architecture diagram, 15-line quick-start, deployed realm links, Mission Control URL, how to run watcher, medic and web app, test instructions, gas numbers, and a "TEST ONLY exploit" section
- [ ] Demo video (≤ 2 min, target 90 s) uploaded and linked
- [ ] Short project description on DoraHacks (use the one-line pitch from Section 2)
- [ ] Project name and branding without a "Gno" prefix (C-9)
- [ ] Submitted before 18 Dec 2026 01:00 UTC / 06:30 IST (aim for 17 Dec evening)

### 18.2 How Antibody maps to the official judging criteria

| Criterion (weight) | Evidence in Antibody |
|---|---|
| Technical quality (40%) | Runtime invariants, rolling meters, cross-realm subscription, off-chain response loop with measured latency, LLM analysis with schema validation, full test suite and gas benchmarks; everything works as described on Onyx |
| User appeal (20%) | Mission Control with a live feed; the Attack Lab, where judges run the attack from their own wallet and watch it fail; one-import adoption |
| Creativity (20%) | Contact tracing for smart contracts: an exposure scan over on-chain source, private encrypted advisories and attack-replay-verified vaccines. No tool on any chain does this (2.2a). Plus runtime enforcement, herd immunity and source-level autopsy, which exist only because Gno puts source on-chain |
| Docs and demo (20%) | Four-act split-screen video with visible block heights; README with quick-start, architecture, deployment links and gas numbers |

### 18.3 DoraHacks page assets

- [ ] Cover image: Mission Control with a red "Paused" Vault A and a fresh antibody row
- [ ] Tags: Smart Contracts, AI, DeFi, Security, Gno.land
- [ ] Links: repo, video, Mission Control, Attack Lab, registry on gnoweb, one autopsy page

### 18.4 After submission: Builder Retention Prize

Winners can earn up to the upfront prize again at month 3 and up to twice it at month 6. Judges review mainnet liveness, active development (at least one release or mainnet deployment per month), unique users (50 by month 3, 100 by month 6), transactions directly calling the project's realms (500 / 1,500), monthly active addresses (20 / 50), adoption (at least one other project imports or uses it), community size (200 / 500) and activity (two public updates per month). Team-funded wallets do not count.

| Item | Plan |
|---|---|
| Mainnet | Deploy package, registry and a public lab to `gnoland-1` in January 2027 (no faucet: budget GNOT from the prize) |
| Adoption | Integrate Antibody into at least one outside protocol; the import-based design counts directly toward "imports or uses it" |
| Usage | Public Attack Lab and an Enroll flow generate visitor-signed calls to our realms; watcher and Medic calls do not count and are excluded from our reporting |
| Cadence | Monthly release; two public updates per month |

---

## Appendix A. Traceability matrix

| Demo act / goal | Requirements | Tests |
|---|---|---|
| Hook: unguarded drain | FR-D-10, FR-D-11, FR-D-13, FR-D-14 | T-20 |
| Act 1: Block | FR-G-10, FR-G-11, FR-G-20, FR-G-21, FR-G-22, FR-D-02 | T-01, T-02, T-11, T-13, T-20, T-21 |
| Act 2: Immunize | FR-W-01..05, FR-W-10, FR-W-20..24, FR-W-35, FR-G-03, FR-R-10..14, FR-R-20, FR-F-04, FR-F-10 | T-03, T-15, T-30, T-31, T-32, T-51 |
| Act 3: Herd immunity | FR-G-30..34, FR-R-13, FR-D-12 | T-23, T-34 |
| Act 4: Autopsy | FR-M-01..04, FR-M-10..14, FR-M-20..22, FR-R-21, FR-R-22, FR-F-13, FR-F-40 | T-24, T-25, T-30, T-53 |
| Mission Control | FR-F-01..06, FR-F-10..16, FR-R-35, FR-R-36, FR-G-26 | T-05, T-19, T-50, T-51, T-54 |
| Attack Lab | FR-F-20..25, FR-D-17, FR-R-18, FR-W-36, FR-M-17 | T-17, T-52, T-56 |
| On-chain dashboard | FR-R-30..34, FR-D-20, FR-D-21, FR-G-25 | T-35 (visual) |
| Adoption in 15 lines | FR-D-22, FR-F-15, NFR-09, C-7 | T-04, README check |
| Rules compliance | C-6..C-10, FR-D-13, FR-D-16 | T-04, T-55 |
| Safety of Antibody itself | TH-01..TH-16, NFR-07 | T-01, T-14..T-17, T-22, T-25, T-33, T-53, T-55, T-56 |
| Performance | NFR-01..04, NFR-17..19 | T-30, T-35, T-40, T-50..T-52 |

## Appendix B. Repository layout

```
antibody/
  gno/                              # paths shown with <ns>; deploy.sh substitutes the address
    p/<ns>/antibody/                # Shield, Guard, Meter, Status, StatusJSON, Banner
    p/<ns>/antibody/packs/grc20/
    p/<ns>/antibody/packs/vault/
    p/<ns>/antibody/packs/escrow/
    r/<ns>/registry/                # registry realm + JSON getters + Render dashboard
    r/<ns>/vaulta/                  # guarded, intentionally vulnerable
    r/<ns>/vaultaunguarded/
    r/<ns>/exploit/                 # attack realm (TEST ONLY, allowlisted targets)
    r/<ns>/labvault/                # Attack Lab copy of Vault A
    r/<ns-b>/lendb/                 # Vault B, other team, subscriber
    r/<ns-b>/lablend/               # Attack Lab copy of Vault B
  watcher/                          # Go: ingest, policy, respond, SSE /events, lab reset
  medic/                            # Go: evidence, LLM, publish
  web/                              # Next.js 15 Mission Control
    app/                            # /, /realms/[path], /antibodies, /autopsy/[id], /lab, /adopt, /about
    components/
    lib/gno.ts  lib/types.ts  lib/adena.ts  lib/useLiveFeed.ts
  scripts/
    deploy.sh                       # one-command deploy to gnodev or Onyx, namespace substitution
    attack.sh                       # scripted demo run with timestamps
  docs/
    SRS.md  ARCHITECTURE.md  GAS.md
  README.md  LICENSE
```

## Appendix C. Day-1 gate findings (9 Dec 2026)

Toolchain pinned to **gno v1.8.1-rc.1** (commit 296f29a), the version Onyx runs (`misc/deployments/onyx.gno.land/UPGRADES.md`). Gate realm: `gno/r/<ns>/gatevictim`.

| Test | Result | Evidence |
|---|---|---|
| T-01 recover bypass | **PASS** | Filetest: a calling realm's `defer recover()` never runs; the cross-realm panic aborts the program. Matches the interrealm spec ("when a panic crosses a realm boundary … the Machine aborts"). |
| T-02 state revert | **PASS** (gnodev) | `Bump(true)` increments then panics; the tx lands at height 3 failed and `Count()` stays 0. |
| T-03 error visible off-chain | **PASS** (gnodev + Onyx) | gnodev: `/tx` and `/block_results` carry the string. Onyx: failed tx `BlIgc/YpIJs206c0XlrxInnAXWsXIfcPawhnpdP83YI=` at h=1735162 shows it via RPC `/tx` and via the indexer (`getTransactions` → `success:false`, `response.error` = `ANTIBODY:INVARIANT:gate-solvency:count=1`). The indexer endpoint is `/graphql/query`; `/graphql` is the playground. |
| T-04 address-namespace deploy on Onyx | **PASS** (Onyx) | `p/<ns>/gatepkg` (h=1735138, tx `ic8BrhFP…ZQg=`) and `r/<ns>/gatevictim` importing it (h=1735149, tx `Qtl7Gx6V…Tz80=`) deployed by `deploy.sh`; each went inert→live in about 35–50 s. addpkg to `gno.land/r/antibodygate/notmine` was rejected with `unauthorized user`. |
| T-05 JSON via `vm/qeval` | **PASS** (gnodev + Onyx) | `gatevictim.InfoJSON()` read from Node (`scripts/gate/t05-qeval.mjs`) and through `web/lib/gno.ts`: the envelope with an embedded quoted string survives intact (Onyx h=1735163). `qeval` returns Go-quoted `("..." string)`, which can carry `\x`, `\a`, `\v`, `\U` escapes that JSON.parse rejects; `unquoteGo` decodes them. |

### Findings that change requirements

1. **Failing transactions are not broadcast by default.** `gnokey maketx ... -broadcast` simulates first and does not send a tx whose simulation fails; it lands on-chain only with `-simulate skip`. Wallets that simulate (likely Adena) behave the same. Consequence: an attacker who simulates is still stopped by the guard (Act 1 holds), but leaves no on-chain signal, so the watcher cannot immunize others from that attempt. **New risk R-14.** Mitigations:
   - Demo runner and exploit scripts broadcast with `-simulate skip` (a blind or automated attacker).
   - Attack Lab: check on day 5 whether Adena broadcasts a failing `DoContract`; if not, the Lab sends the attack as a tx built by the page and broadcast via Adena's sign-only path plus RPC `broadcast_tx_commit`, or the Lab explains the simulate-blocked case and the watcher-side immunization is shown from the scripted attacker.
   - README states the limit honestly: herd immunity triggers on landed attacks; simulated-and-abandoned attacks are stopped but not fingerprinted.
2. **Cross-call syntax changed.** Crossing calls are `fn(cross(cur), ...)` from a function that receives `cur realm` (filetest `main(cur realm)`), not `fn(cross, ...)`. All code samples in Sections 10–11 are read with this syntax.
3. **Guard API takes `cur`.** A `/p/` package cannot see its caller except through the realm value. API becomes `shield.Guard(cur, fn)`, `shield.Trip(cur, reason)`, `shield.Unpause(cur)`, `shield.SetGuardian(cur, a)`, `shield.Ignore(cur, id)`; identity comes from `cur.Previous()` (never `IsCurrent()`, never `chain/runtime/unsafe`), per the repo's security guidance.
4. **Subscription takes a function, not a path.** A `/p/` package cannot call a realm by string path. FR-G-30 becomes `shield.Subscribe(name string, isBlocked func(address, string) (bool, string), minSeverity int)`, with the adopting realm passing `registry.IsBlocked`. Adoption still fits in 15 lines (one extra import).
5. **MsgRun is restricted on Onyx.** `vm:p:run_submitters` = one GovDAO address, so nobody else can send MsgRun there. FR-D-15, FR-M-03 and T-24 move to **gnodev only**; the cut list already places them low.
6. **Deploys go live after an approver.** Onyx runs `code_submission_policy = inert`: `addpkg` stores the package inert until the gpao oracle type-checks it and sends `MsgEnablePackage` (seconds). `deploy.sh` must poll `vm/qpkgmeta_json` until `"status":"live"` before deploying dependants. gpao checks types only, not behaviour.
7. **Workspace.** `gno/gnowork.toml` lets local imports resolve for `gno test` and gnodev.

### C.2 Day 0 delivered (9 Dec 2026, rebuilt from scratch)

| Item | Where | State |
|---|---|---|
| Gate T-01..T-03 re-run on a fresh gnodev | `scripts/gate.sh gnodev` | PASS |
| Gate T-01..T-05 on Onyx | `scripts/gate.sh onyx` | **PASS** (9 Dec, 18:34 IST). The day-1 gate is closed |
| Toolchain pinned | `vendor-tools/gno` at 296f29a (tags v1.8.1-rc.1 and v1.8.1); binaries in `~/go/bin` | Done |
| `deploy.sh` with namespace substitution | `scripts/deploy.sh <network> [filter]`, `scripts/packages.txt`, `config/networks/*.env` | Done; idempotent (skips live packages); polls `vm/qpkgmeta_json` until `live` when `WAIT_LIVE=1` (Onyx) |
| Keys | `.keys/` gnokey home (gitignored) | Dev keys `dev-ns/nsb/watcher/lab` from the public gnodev test1 seed (indexes 0..3). Onyx keys `onyx-ns/nsb/watcher/lab` are random; mnemonics in `.keys/onyx-mnemonics.txt` (0600) |
| Competitor review | `docs/competitors.md` | Done (Crucible, Cartograph, KilnSwitch; Bastion not found) |
| Next.js 15 scaffold, strict TS, Tailwind v4 | `web/` | Builds; lint and typecheck clean |
| Shared types from 11.4 | `web/lib/types.ts` (zod) | Done |
| RPC client | `web/lib/gno.ts` (`qeval`, `json`, `render`, `file`, `height`) | Done; live-tested on gnodev |
| Mission control layout on mock data | `web/app/page.tsx`, `web/lib/mock.ts` | Done; mock data validated by the real schemas |

**Decisions taken on Day 0** (binding for later phases):

1. **Canonical source addresses.** Source under `gno/` uses the dev addresses (`<ns>` = `g1jg8m…sqf5`, `<ns-b>` = `g1kcdd…992f`, watcher `g1d598…mypg`, lab owner `g1w4qq…nfem`) so `gno test` and gnodev run unchanged. `deploy.sh` copies to `build/<network>/` and rewrites all four to the network's key addresses; filetests and `_test.gno` files are not deployed.
2. **Enum strings are lowercase** in JSON: realm status `active|paused|retired`, antibody status `active|retired`, invariant `lastResult` `pass|fail|unchecked`.
3. **`StatsJSON` data** = `{protectedRealms, activeAntibodies, trips24h, blockedCalls}`. **List getters** return `{page, total, items[≤50]}` inside the envelope. Empty optional strings are `""`, never `null`; `expiresAt` is `0` when there is no expiry.
4. **Shield `StatusJSON`** = `{name, state, invariants[{id, enabled, lastResult}], meters[{id, enabled, windowBlocks, limit, used}], tripCount, lastTripReason}`.
5. **gnodev does not enforce namespaces**, so namespace rejection is tested only on Onyx.
6. **Onyx gas.** Gas price is 1 ugnot per 1,000 gas (`auth/gasprice`); `GAS_FEE=100000ugnot` with `GAS_WANTED=50000000` clears it twice over (0.1 GNOT per tx). Gate deploys used about 3.3–3.7 M gas. Storage costs 100 ugnot per byte.
7. **Funding.** One faucet run funds `onyx-ns` (300 GNOT received); `scripts/fund.sh onyx <ugnot>` splits it to the other keys (45 GNOT each on 9 Dec).
8. **Inert deploys take 35–50 s to go live** on Onyx. A full deploy of about 12 packages will take about 10 minutes, which matters for R-4 (testnet reset near the deadline).

### C.3 Phase 1 delivered: guard package (9 Dec 2026)

`gno.land/p/<ns>/antibody` (+ `antibody/jsonw`), 4 files of 120–240 lines (NFR-11).

| Requirement | State | Test |
|---|---|---|
| FR-G-01..05 lifecycle, owner/guardian, rotate, transfer | Done | T-10 unit + on-chain |
| FR-G-10, 11 Guard order and `ANTIBODY:<CODE>:<rule>:<detail>` | Done | T-11, T-12 |
| FR-G-13 `Banner()` (+ `StatusMarkdown()` for FR-D-20) | Done | unit + on-chain Render |
| FR-G-14 nesting (S) | Done; depth restored by defer even if fn panics | unit |
| FR-G-20..24 invariants and meters, runtime enable/disable | Done; meters saturate instead of overflowing | T-11, T-13 |
| FR-G-25, 26 `Status()`, `StatusJSON()` | Done; validated by the web zod schema against a live realm | web contract test |
| FR-G-30..33 subscription, caller identity, local Ignore | Done | unit + on-chain |
| FR-G-12 event before panic (S) | Done: `AntibodyReject` (code, rule, caller, callerPath, height) emitted before INVARIANT/RATE panics. **Verified on gnodev (h=15): v1.8 drops events of failed txs**, both on-chain (`block_results` Events = null) and in `-simulate only` (`EVENTS: []`). The watcher therefore parses the error string (FR-W-03) | gnodev check |
| FR-G-15 trusted caller realms (C) | Done: `TrustCaller(path)` at init, `UntrustCaller(0, cur, path)` owner only. Skips BLOCKED only; users and MsgRun are never trusted; invariants, meters and pause still apply | unit |
| FR-G-40 Breaker adapter (C) | Done: `Breaker{IsPaused(); Trip(reason)}`, `SetBreaker(b)`. Guard rejects `ANTIBODY:PAUSED:external-breaker:...`, Shield.Trip propagates, Status reports paused; unpausing the external breaker stays with its owner | unit |

Evidence:
- `gno test ./...`: 13 package tests.
- Filetests: T-01 with the real guard (a calling realm's `recover()` cannot keep the INVARIANT rejection).
- `scripts/test/phase1.sh gnodev`: 18/18 on-chain checks against the TEST ONLY fixtures `r/<ns>/abtestvault` and `r/<ns>/abtestregistry`. These cover real revert, RATE across blocks, BLOCKED via a registry function stored at init and used in later txs, breaker roles, Render banner and StatusJSON.

**Decisions taken in Phase 1** (binding):

1. **`(_ int, rlm realm)` convention.** Gno treats any function whose first parameter is a `realm` as crossing, and a `/p/` package may not declare one. So `Guard`, `Trip`, `Unpause`, `Retire`, `SetGuardian`, `TransferOwner`, `Ignore`, `Unignore`, `SetInvariantEnabled` and `SetMeterEnabled` take a placeholder `int` first, as `p/nt/ownable` does. Adopters write `shield.Guard(0, cur, func() {...})` and `shield.Trip(0, cur, reason)`.
2. **`BlockCheck` is `func(addr address, realmPath string, minSeverity int) (bool, string)`.** Severity filtering happens in the registry, so the phase-2 registry exports `IsBlocked(addr, realmPath, minSeverity)` (three arguments; FR-R-13 amended).
3. **Caller identity:** user call gives (user, ""); code realm gives (realm address, pkg path); MsgRun (ephemeral) gives (signing user, "").
4. **A failing invariant cannot persist `lastResult = fail`**, because the call reverts. A `Trip` whose reason contains `ANTIBODY:INVARIANT:<id>` marks that invariant failed, and `Unpause` resets it to `unchecked`. The watcher passes the rejection string as the trip reason.
5. **`StatusJSON` is enveloped** (`{"height","data"}`, like the registry) and adds `owner`, `guardian` and `lastTripHeight` to App. C.2 decision 4.
6. **Retired** is terminal (owner only); guarded calls then reject with `ANTIBODY:PAUSED:breaker:retired`.
7. **Unauthorized admin calls panic with `antibody: unauthorized: ...`** (lowercase, no `ANTIBODY:` prefix), so the watcher never treats them as attack signals.
8. **Gno test gotcha:** unit tests do not revert state on panic the way a transaction does; tests that check rejections account for that.
9. **RPC CORS:** gnodev and Onyx both return `Access-Control-Allow-Origin: *`, so Mission Control's browser code can poll the node directly (block ticker).

### C.4 Phase 2 delivered: registry realm (10 Dec 2026)

`gno.land/r/<ns>/registry`, 4 files (registry, antibodies, json, render) on `p/nt/avl/v0` (live on Onyx).

| Requirement | State |
|---|---|
| FR-R-01 Enroll; FR-R-02 reporters; FR-R-03 TransferAdmin (S) | Done |
| FR-R-10..15 Publish with evidence, address and path indexes, IsBlocked, severity/status/expiry, Retire | Done |
| FR-R-17 reporter false-positive count (S) | Done |
| FR-R-18 lab realms give sandboxed antibodies with expiry ≤ labMaxExpiry (200) | Done |
| FR-R-20..22 LogTrip, AttachAutopsy (8 KB cap), `Render("autopsy/<id>")` | Done |
| FR-R-23 immutable autopsy + addenda (S) | Done |
| FR-R-30..34 Render home, realms, antibodies, trips, realm/<path> (S) | Done; gnoweb Markdown only, table/code text sanitized |
| FR-R-35, 36 JSON getters with height envelope | Done; validated against the web zod schemas on a live chain |
| FR-R-16 source-hash matching (S) | Done (see C.5) |
| FR-R-04 per-realm reporter allowlist (C) | Done (see C.5) |

Evidence:
- `gno test`: 8 registry tests (T-15, T-16, T-17, T-19, enrolment, trips/autopsy, Render, admin).
- `scripts/test/phase2.sh gnodev`: 25/25, and passes on re-run. It drives the loop the watcher will automate: attack tx reverts with INVARIANT → watcher Trip → LogTrip → Publish (idempotent) → attacker retry rejected `ANTIBODY:BLOCKED:<id>` while a user is served → autopsy (immutable) → victim owner retires → attacker unblocked.
- `phase1.sh` still 15/15.
- Mission Control built with `NEXT_PUBLIC_NETWORK=gnodev` renders the live registry and realm status.

**Decisions taken in Phase 2** (binding):

1. **Ownership = namespace.** `Enroll` records the realm's owner as the address in its path (`gno.land/r/<owner>/...`), since only that address can deploy there. It may be called by that address, by the realm itself (self-enrolment from `init` via `cur.Previous().PkgPath()`), or by the admin.
2. **Amended signatures:**
   - `IsBlocked(addr, realmPath, minSeverity)` (C.3 decision 2)
   - `AttachAutopsy(cur, antibodyID, markdown, model, promptVersion)` (the data model needs model and prompt version)
   - `LogTrip` returns the trip ID
3. **New calls:**
   - `MarkActive(cur, path)`: reporter, owner or admin, after an unpause or lab reset
   - `CountBlocked(cur, path, n)`: reporter; feeds the blocked-calls counters (FR-W-10)
   - `AddAddendum`, `SetLabMaxExpiry`, `SetMissionControlURL` (http(s) only)
4. **Idempotency in the registry too.** Re-publishing an active fingerprint (caller, caller path, victim, rule) returns the existing ID; `LogTrip` with a known tx hash returns the existing trip (FR-W-24).
5. **JSON shapes.**
   - `RealmsJSON` data is an array.
   - List getters are `{page (from 0), total, items ≤ 50}`, newest first.
   - A missing record gives `"data": null`.
   - Antibody `status` is `active | retired | expired` (expired computed from `expiresAt`), plus `retireReason`.
   - ProtectedRealm adds `blockedCalls`.
6. **Non-JSON getters** (`GetAntibody`, `ListAntibodies`, `ListTrips` in 11.3) are not built; the JSON getters serve tools and the web app.
7. **gnodev** now preloads `gno.land/p/nt/avl/v0` (`scripts/gnodev.sh`), matching Onyx genesis.
8. **Test gotcha:** `testing.SetRealm` affects only the calling frame, so tests call it inline, not through a helper.
9. **Feed fallback.** Until the watcher's SSE stream exists, Mission Control rebuilds the feed from on-chain trips and antibodies and shows "Live feed offline" (FR-F-05).

### C.5 Registry extras and first Onyx deploy (10 Dec 2026)

**FR-R-16 source-hash matching (T-22).**
- `PublishVariant(cur, parentID, deployer, newPath, sourceHash)`:
  - reporter only; the hash must equal a live parent's
  - the variant inherits the parent's victim, rule, severity, sandbox expiry and evidence tx, and records `parentID`
  - idempotent per (parent, path)
  - the copy is blocked by path and by deployer address before it attacks
- `FindBySourceHash` returns the oldest live antibody for a hash; FR-M-17 autopsy reuse needs this too.
- `SourceHashesJSON` gives the watcher (FR-W-34) its match set.
- The hasher lives in `watcher/srchash` (Go module `watcher/`, also used by the Medic for FR-M-15). It hashes a package directory, or a deployed package through `vm/qfile`. The hash is `ast1:` plus SHA-256 over the token stream, where:
  - local identifiers are renamed in order of first use
  - literal values, comments, whitespace and file names/order are ignored
  - keywords, predeclared Gno names, import paths and selectors on imports are kept
- TEST ONLY fixtures `r/<ns-b>/abtestexploit` and `abtestexploitcopy` hash equal on chain.

**FR-R-04 per-realm reporters.**
- `TrustReporter` and `UntrustReporter` are callable by the realm owner or the admin; at most 10 reporters per realm.
- A non-empty list limits who may write about that realm: Publish, PublishVariant, LogTrip, CountBlocked, MarkActive, AttachAutopsy and AddAddendum.
- An empty list means every registry reporter.
- Realms JSON gains `reporters[]`; antibody JSON gains `parentID`.

**Onyx deploy.** Live as of h=1753877:
- `p/<ns>/antibody/jsonw` and `p/<ns>/antibody`
- `r/<ns>/registry` and `r/<ns>/abtestvault`
- `r/<ns-b>/abtestexploit` and `abtestexploitcopy`

Here `<ns>` is g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e and `<ns-b>` is g1ck0kg3qr5ljfzy6nn4g50xye8umeqgqteeexcv.

| Check | gnodev | Onyx |
|---|---|---|
| `phase1.sh` | 15/15 | 15/15 |
| `phase2.sh` (44 checks, incl. T-22 and FR-R-04) | PASS, re-runnable | PASS on the 2nd run; the 1st had one unrecorded transient tx error on "republish is idempotent" (the error capture is now fixed to show the node's message) |
| web live contract tests | 14/14 | 14/14 |
| Mission Control with `NEXT_PUBLIC_NETWORK=onyx` | – | renders live registry data |

Also public at https://onyx.testnets.gno.land/r/g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e/registry.

**Decisions** (binding):

1. **Deployed code is immutable.** A change to the guard package or the registry API needs a new path (e.g. `p/<ns>/antibody/v2`, `r/<ns>/registry/v2`), and the old registry's data stays where it is. Later phases add new realms and keep these APIs.
2. **The registry addpkg needs about 52M gas** (43M on Onyx), over the 50M call limit. `deploy.sh` uses `ADDPKG_GAS_WANTED=200000000` (Onyx block MaxGas is 3B; fee 0.2 GNOT).
3. **Allowlists gate writes, not reads.** `IsBlocked` keeps the 3-argument `BlockCheck` signature, so a realm's allowlist decides who may write about it, not which antibodies it honours.

### C.6 Phase 3 (partial) and Phase 4 watcher (10 Dec 2026)

**Phase 3, done:**
- **Invariant packs** `p/<ns>/antibody/packs/{vault,grc20,escrow}`, covering FR-D-01..03 and T-18. Each pack passes correct behaviour and rejects its seeded bugs under `Shield.Guard`.
  - `vault`: `vault-solvency` (assets cover shares at the high-water share price; `FeeEvent` resets the mark), `vault-backing`, and an optional `withdraw` meter.
  - `grc20`: supply-sum, supply-paths and no-negative.
  - `escrow`: release-once, payout and locked; the event rules are checked first.
- **Mission Control pages** on live registry data (FR-F-11, FR-F-12): `/antibodies` (paged), `/realms/[...path]`, and a plain-text `/autopsy/[id]`.

**Phase 3, not done:**
- The intentionally vulnerable demo realms (Vault A, A-unguarded, Vault B, lab realms) and the allowlisted exploit realm (FR-D-10..13, FR-D-17).
- T-20 and T-23 on those realms.

The TEST ONLY fixtures `abtestvault`, `abtestexploit` and `abtestexploitcopy` stand in for them in every loop test until they exist.

**Phase 4, the watcher** (`watcher/`, Go 1.25, gno v1.8.1 libraries):

| Requirement | State |
|---|---|
| FR-W-01 ingestion | RPC polling of `/block` + `/block_results`, amino-decoded messages. The indexer subscription is not used: the RPC carries everything needed and works on gnodev too |
| FR-W-02..04 detection | Rejection parsed from the DeliverTx log. The victim is the stack frame after `Shield.Guard`, the calling realm the next differing frame, and the signer comes from MsgCall/MsgRun. Realms not enrolled in the registry are ignored |
| FR-W-05 cursor | Done; T-31 passed (see below) |
| FR-W-10, 11, 13, 24 policy | Done: K-in-W per realm; allowlisted signers trip the realm but never get an antibody; duplicates are suppressed only within one block, and across blocks the registry's idempotency decides |
| FR-W-20..22 response | Trip, LogTrip and Publish are signed with consecutive sequence numbers and broadcast together, so the three separate transactions can share a block. Failed sends are retried 3 times; transactions that fail on-chain are not retried. The Medic job goes to `state/medic/queue/<id>.json` |
| FR-W-23 | Keys stay in the gnokey keybase; the password comes from an env var or the gitignored file and is never logged |
| FR-W-30..32, 35 | YAML config per network, JSON decision lines, `-live` coloured feed, `/healthz`, SSE `/events` (50-event replay, 15 s heartbeat, CORS allowlist) |
| FR-W-34 (C) | The addpkg source-hash matcher calls `PublishVariant` |
| FR-W-36 lab reset | Implemented with a distinct lab key; untested until the lab realms exist |
| FR-W-12 simulation (S), FR-W-33 webhooks (C), FR-W-37 (C) | Not done |

**Measurements:**
- **T-30 shape on Onyx:** attack at h=1754957; Trip, LogTrip and Publish all in h=1754959, 7.4 s later. That is trip +2 blocks and antibody +2 blocks, inside the ≤2 and ≤3 targets.
- **gnodev** mints one block per transaction, so block counts there say little. In wall-clock time the trip came 0.95 s after the attack and the antibody 1.57 s after it.
- **T-31:** an attack sent while the watcher was stopped was handled on restart; a second restart took 0 actions.
- **T-32:** covered by the policy unit tests plus on-chain idempotency.
- **Browser check:** with Mission Control on gnodev and the watcher running, an attack streamed 5 events into the feed and flipped the realm card to Paused, showing the failed invariant.

**Decisions** (binding):

1. **Replay after downtime.** The watcher processes every block missed while it was down (FR-W-05). Before running `scripts/test/*.sh`, stop the watcher, or delete `watcher/state/<net>/cursor.json` before its next start; otherwise it acts on the test attacks afterwards. This happened once on 10 Dec and was cleaned up.
2. **Fresh pages.** Mission Control pages render on every request (`force-dynamic`, `no-store` reads) instead of caching for 5 s, so a watcher event followed by `router.refresh()` shows fresh state.
3. **Web FeedEvent** stays the 7-type enum. The watcher adds optional fields (`code`, `callerPath`, `detail`, `attackTx`, `attackHeight`, `error`), which zod strips.


### C.7 Phase 5: AI Medic and safe autopsy pages (10 Dec 2026)

The Medic is `watcher/internal/medic`, run in-process by the watcher when `medic.enabled` is set. It shares the reporter key; `chain.Signer` now serialises its own calls. `cmd/medic` renders one job without attaching it, and `-prompt` prints exactly what the model would see.

| Requirement | State |
|---|---|
| FR-M-01 | Drains `state/<net>/medic/queue`; each job moves queue → work → done/failed, and jobs left in work/ resume on restart |
| FR-M-02, 03 | Attacker realm source via `vm/qfile`; MsgRun source from the job's `runFiles`; test files excluded |
| FR-M-04 | Victim source plus a 30-line excerpt of wherever the rule ID is defined (the victim itself, or an imported `p/` pack) |
| FR-M-05 (S) | The victim's `StatusJSON()` after the attack, when it exposes one (before-state not collected) |
| FR-M-10..12 | Prompt `medic-v1`: a fixed system prompt plus tagged blocks (`<facts>`, `<attacker_source>`, `<victim_source>`, `<invariant_source>`, `<victim_status>`). The answer is constrained by a structured-output JSON schema and then validated in code (fields, enum, ≤ 2-sentence summary, 1..8 steps, length caps). Invalid output is retried once with the validator's message; API errors, refusals and timeouts go straight to the rule-based template |
| FR-M-13 | Only public chain data is sent; the API key comes from the SDK credential chain (`ANTHROPIC_API_KEY` or an `ant auth` profile), never from config or the repo |
| FR-M-14 | Header line: "AI-generated; verify before acting", model and prompt version. The model recorded is the one that answered. Template reports say they are rule-based |
| FR-M-17 (S) | A lab job whose source hash already has an autopsy gets a "Repeat of autopsy #N" page without a model call (`state/medic/byhash.json`) |
| FR-M-20..22 | Markdown is always ≤ 8192 bytes: the MsgRun source excerpt shrinks first, then the analysis is cut, and the facts section is never cut. "Verified on-chain facts" is built from the job only, with links to attacker source on gnoweb (`$source`), the tx on the explorer, the victim, the registry antibodies page and the Mission Control realm page |
| FR-M-15, 16 | The source hash comes from the watcher (FR-W-34). The MCP tool (C) is not done |

**Model:** `claude-opus-5-5` at effort `medium`, through the Messages API with the server-side fallback beta (`fallbacks: "default"`). If a safety classifier declines to analyse exploit code, a fallback model answers inside the same call, and the report names whichever model answered. Thinking is left at the model default. Each job has a 45 s analysis budget (`medic.timeout_s`) so the autopsy can land within FR-M-21's 60 s. Set `model: ""` for template-only reports.

**TH-08 (prompt injection):** comments are removed with the Go scanner before the source reaches the prompt; string literals are kept intact. The system prompt treats all source as untrusted data, and the facts section never contains model text. Model prose is made inert before rendering: no raw HTML, no links or images, control and bidi characters removed. Snippets go in a fence longer than any backtick run they contain.

**TH-14 / FR-F-40 (stored XSS):** `/autopsy/[id]` renders through `web/lib/markdown.ts`, a parser for the Medic's Markdown subset that outputs React elements, never `innerHTML`. Raw HTML stays text, only links that parse as `http(s)` survive, and images become their alt text. All pages also send `Content-Security-Policy: object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; img-src 'self' data:`, plus `nosniff` and `no-referrer`.

**Tests:**
- Go: 13 Medic unit tests.
  - Comment stripping covers the T-25 fixture.
  - The prompt never contains the injected text.
  - The retry runs only on invalid output, and refusals and API errors go straight to the fallback.
  - The request shape is checked against a fake API: model, `fallbacks`, beta header, JSON-schema `output_config`, `thinking` left unset.
  - Rendering: links, the 8 KB cap with multibyte input, the T-24 MsgRun source section, neutralised T-53 model text, and fence escaping.
  - Worker: FR-M-17 repeat, already-attached, and no retry after an on-chain rejection.
- Web: 5 tests in `lib/markdown.test.ts`. T-53 payloads (`<script>`, `<img onerror>`, `javascript:`/`data:`/`vbscript:` links, tracking images, `<svg onload>`, `<iframe>`) produce no executable markup.

**Live on gnodev:** realm-path attack (`abtestexploit.Drain`) → trip, log, publish → autopsy on-chain.
- Run 1: attack h=5339, antibody #20, autopsy #5 at h=5348, 1.2 s after the job was queued.
- Run 2: antibody #21, autopsy #6, 0.75 s after the job was queued.
- Both ran the rule-based path because this machine has no Anthropic credentials. The `/autopsy/6` page rendered with working links and the CSP header.
- Both test antibodies were retired and the vault reset; phase-2 still passes 44/44.

**Open for Phase 5:**
- An LLM run with real credentials, and T-25 end to end (needs an exploit realm with injection comments on-chain).
- T-24 on-chain (needs a MsgRun attack on gnodev).
- `/lab` and `/adopt`: done in C.8.

**Decisions** (binding):
1. **The registry's own warning.** The registry's `Render` prints its own "AI-generated" warning on every autopsy, rule-based ones included. The deployed registry is immutable, so this stays; the autopsy body says which kind it is.
2. **Autopsy-reuse cache is local.** The FR-M-17 map lives in `state/<net>/medic/byhash.json`. After a gnodev chain reset, delete `watcher/state/gnodev/medic/` along with `cursor.json`.

### C.8 Attack Lab and Adopt pages (10 Dec 2026)

**`/lab`** (FR-F-14, FR-F-20..25):
- **Server page:** reads the lab state through `getLabState()`; the client runner polls `GET /api/lab?addr=` every 3 s.
- **Wallet:** `lib/adena.ts` wraps the injected provider (API as documented at docs.adena.app/integrations):
  - `AddEstablish` accepts `ALREADY_CONNECTED`.
  - When the wallet is on another chain it calls `SwitchNetwork`, and on `UNADDED_NETWORK` adds the network with `AddNetwork` first.
  - `DoContract` sends a single `/vm.m_call`.
  - A reverted call is a normal result: the `ANTIBODY:<CODE>` line is parsed from the chain log, or from the whole response if there is no log.
- **Steps (FR-F-21):** four, each shown with its tx link, block, blocks since the attack and seconds since the attack (FR-F-22).
  - If Adena does not return a hash for a failed tx (its docs don't say whether it does), the attack's hash and height come from the watcher's `signal` event for the visitor's address.
  - The trip, antibody and autopsy come from the SSE feed, or from the registry when the feed is offline.
- **Paused lab vault (FR-F-23):** the page shows a countdown to the lab reset, `lastTripHeight + lab.resetBlocks - height`, plus a link to the latest lab autopsy.
- **Blocked visitor (FR-F-24):** an active sandbox antibody shows its expiry height.
- **Not ready:** a "Lab not ready on this network" panel says which piece is missing: the exploit realm is not deployed, a lab realm is not enrolled, or a lab realm lacks the `lab` flag.
- **Targets (FR-F-25):** only the two preset paths (`paths().labVault`, `labLend`), never visitor input.

**Interface the exploit realm must provide** (binding, FR-D-13): `func Attack(cur realm, target string)` in `gno.land/r/<ns>/exploit`. It must panic "TEST ONLY: target not allowlisted" for any target outside its allowlist. Override the function name with `NEXT_PUBLIC_LAB_EXPLOIT_FN`. The lab realms are `r/<ns>/labvault` and `r/<ns-b>/lablend`; enrol both, flag them with `SetLab`, and they must export `StatusJSON()`.

**`/adopt`** (FR-F-15, FR-F-32):
- **Inputs:** address (typed, or filled in from Adena), realm name and display name.
- **Generated, each with a copy button:**
  - the guarded realm skeleton, with this network's `p/<ns>/antibody` and `r/<ns>/registry` imports and the watcher as Guardian;
  - the `gnokey` commands for addpkg, `Enroll` and an optional `TrustReporter`;
  - an Adena-signed `Enroll`.
- **Shell quoting:** the display name is single-quoted for the shell.
- **The skeleton is tested:** `lib/adopt.test.ts` writes it into `gno/r/<ns>/zadoptcheck` and runs `gno test` with a filetest that expects `ANTIBODY:INVARIANT:non-negative`. I deliberately broke that expectation once and saw the test fail, so the step really runs.

**Tests:** 13 new web tests: `lib/adena.test.ts` (connect, switch and add network, call parsing, lab state) and `lib/adopt.test.ts`. The web suite is now 25 passed, with 7 live tests skipped.

**Browser check on gnodev:**
- Both pages render.
- With a fake `window.adena`, connect filled the owner into the generated code. Enrol sent `registry.Enroll(gno.land/r/<addr>/myvault, "My Vault")` and showed the registry's error line.
- `/lab` connected and kept the attack disabled with the not-ready panel, which is correct while the lab realms are absent.
- The CSP `frame-ancestors 'none'` blocked an iframe, which confirms the header is live.
- The only remaining dev-overlay issues come from browser extensions. `<body>` gets `suppressHydrationWarning` because extensions edit its class.
- The 375 px width check (FR-F-42) was reviewed in code, not measured: the automation window could not be resized. Long paths now wrap.

### C.9 Phase 6: Onyx deploy, gas, hosting (10 Dec 2026)

- **Packs on Onyx.** `packs/vault`, `packs/grc20` and `packs/escrow` were added to `scripts/packages.txt` and deployed, together with the TEST ONLY benchmark realm `r/<ns>/abbench`. Addpkg gas was 4.7M to 6.5M each.
- **T-40 (NFR-01 not met).** Guarded withdraw 11,004,900 gas against 3,390,599 plain on Onyx (+224.6%). Per-feature costs are in the README. The registry subscription, about 4.2M, dominates and seems to come from loading the registry realm's objects. One attempt, moving the nesting depth into a separate object, cost more gas and was dropped. Reducing the cost needs a `/v2` package (a slim blocklist realm or a per-block cache). This is an open decision.
- **T-35 on Onyx, with the Medic.** The run started with `abtestexploit.Drain`.
  - **Timeline:**
    - h=1763287: signal
    - h=1763289: trip, logtrip and the publish of antibody #9 (all 5.6 s after the signal)
    - h=1763291: autopsy #4 attached (5.7 s end to end, analyze 1.7 s)
  - **Medic mode:** rule-based, because there are no Claude credentials.
  - **Earlier autopsy:** the backlog job for antibody #8 was attached as autopsy #3.
  - **Cleanup:** antibody #9 was retired and the vault was unpaused and marked active.
- **T-50.**
  - `next build` passes with `NEXT_PUBLIC_NETWORK=onyx`.
  - `scripts/test/web.sh` covers every page, the missing-autopsy page, the unknown-realm page, `/api/lab` and the CSP header. Against `next start` on Onyx it passed 10/10, with the dashboard in 1.6 s and other pages in 0.4 to 0.7 s.
  - Lighthouse has not been run yet.
- **Hosting.** `watcher/Dockerfile` (multi-stage, non-root, no secrets) and `WATCHER_*` environment overrides (unit-tested). The image was built and run against Onyx and `/healthz` reported ok.
- **Open.**
  - Choose a public host for the watcher and get Vercel access for Mission Control.
  - T-52 (manual run with a fresh Adena wallet) needs the user's lab and exploit realms.
  - A real Claude run of the Medic needs credentials.

### C.10 Website gaps and herd-immunity panel (12 Dec 2026)

- **FR-F-30 Unpause.** `components/owner-panel.tsx` connects Adena and shows Unpause only to the Shield owner of a paused realm. It sends one transaction with two messages, `<realm>.Unpause()` and `registry.MarkActive(realm)` (new `callMany` in `lib/adena.ts`, unit-tested).
- **FR-F-31 Retire.** The panel appears on the realm page and on the autopsy page. Only the victim owner or the registry admin sees it, and a 1–256 character reason is required. `Retire(id, reason)` is sent to the registry.
- **Verification (gnodev).**
  - **Setup:** a real attack by `abtestexploit.Drain` paused abtestvault and raised antibody #25.
  - **Browser check:** with a recording Adena stub, the panel built exactly the expected messages.
  - **Chain check:** the same calls were run with the owner key. Antibody #25 became retired with the reason, the vault returned to active, and the registry status became active.
  - **Not covered:** the two-message transaction itself was not signed by a real Adena.
- **FR-F-16 `/about`.** How it works, why Gno, trust and limits (including the gas overhead), and the TEST ONLY notice. A repo link appears when `NEXT_PUBLIC_REPO_URL` is set. The page is added to the navigation.
- **FR-I-40..43 herd-immunity panel.** Built early from existing data: `lib/herd.ts` (4 unit tests) and `components/herd-panel.tsx` on the dashboard.
  - **Coverage:** subscription is read from each realm's on-chain source via `vm/qfile`. Unreadable realms show as unknown, never as "not subscribed".
  - **Time to immunity:** each antibody is paired with the trip of the same attack transaction. On Onyx: median 2 blocks, p90 5 blocks over 4 incidents.
  - **Other counts:** active and total antibodies, source-hash copies caught (2 on Onyx), and rejected calls.
  - **Not covered:** per-antibody blocked counts and reporter precision need FR-I-42 data that the registry does not store.
- **T-50** now also checks `/about`, the herd panel and the owner panel. It passes 11/11 on Onyx.
