// Mock data for building the layout before the registry exists (SRS 16,
// phase 0). Every record is validated against the real schemas below, so the
// mock cannot drift from SRS 11.4.
import { z } from "zod";
import { getNetwork, paths } from "./network";
import { Autopsy, Antibody, FeedEvent, ProtectedRealm, ShieldStatus, Stats, Trip } from "./types";

const n = getNetwork();
const p = paths(n);
const ATTACKER = "g1ck0kg3qr5ljfzy6nn4g50xye8umeqgqteeexcv";
const WATCHER = "g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg";
const who = (owner: string) => ({ owner, guardian: WATCHER });
export const MOCK_HEIGHT = 18_432;

export const mockStats = Stats.parse({ protectedRealms: 4, activeAntibodies: 2, trips24h: 3, blockedCalls: 17 });

export const mockRealms = z.array(ProtectedRealm).parse([
  { path: p.vaultA, name: "Vault A", owner: n.ns, enrolledAt: 120, status: "paused", lab: false, lastTripID: "3", blockedCalls: 12, reporters: [] },
  { path: p.vaultB, name: "Vault B (lending)", owner: n.nsB, enrolledAt: 140, status: "active", lab: false, lastTripID: "", blockedCalls: 0, reporters: [] },
  { path: p.labVault, name: "Lab Vault", owner: n.ns, enrolledAt: 160, status: "active", lab: true, lastTripID: "2", blockedCalls: 5, reporters: [] },
  { path: p.labLend, name: "Lab Lend", owner: n.nsB, enrolledAt: 161, status: "active", lab: true, lastTripID: "", blockedCalls: 0, reporters: [] },
]);

export const mockStatus: Record<string, ShieldStatus> = {
  [p.vaultA]: ShieldStatus.parse({
    name: "Vault A", state: "paused", ...who(n.ns), tripCount: 1, lastTripReason: "ANTIBODY:INVARIANT:vault-solvency", lastTripHeight: 18_409,
    invariants: [
      { id: "vault-solvency", enabled: true, lastResult: "fail" },
      { id: "share-price-monotonic", enabled: true, lastResult: "pass" },
      { id: "supply-matches-balances", enabled: true, lastResult: "pass" },
    ],
    meters: [{ id: "withdraw-10blk", enabled: true, windowBlocks: 10, limit: 5_000_000_000, used: 4_100_000_000 }],
  }),
  [p.vaultB]: ShieldStatus.parse({
    name: "Vault B (lending)", state: "active", ...who(n.nsB), tripCount: 0, lastTripReason: "", lastTripHeight: 0,
    invariants: [
      { id: "lend-solvency", enabled: true, lastResult: "pass" },
      { id: "supply-matches-balances", enabled: true, lastResult: "pass" },
    ],
    meters: [{ id: "borrow-10blk", enabled: true, windowBlocks: 10, limit: 3_000_000_000, used: 250_000_000 }],
  }),
  [p.labVault]: ShieldStatus.parse({
    name: "Lab Vault", state: "active", ...who(n.ns), tripCount: 6, lastTripReason: "ANTIBODY:INVARIANT:vault-solvency", lastTripHeight: 18_359,
    invariants: [{ id: "vault-solvency", enabled: true, lastResult: "pass" }],
    meters: [{ id: "withdraw-10blk", enabled: true, windowBlocks: 10, limit: 500_000_000, used: 0 }],
  }),
  [p.labLend]: ShieldStatus.parse({
    name: "Lab Lend", state: "active", ...who(n.nsB), tripCount: 0, lastTripReason: "", lastTripHeight: 0,
    invariants: [{ id: "lend-solvency", enabled: true, lastResult: "pass" }],
    meters: [{ id: "borrow-10blk", enabled: true, windowBlocks: 10, limit: 300_000_000, used: 0 }],
  }),
};

export const mockAntibodies = z.array(Antibody).parse([
  {
    id: "2", callerAddr: ATTACKER, callerPath: p.exploit, sourceHash: "ast:7f3a…c21", victim: p.vaultA,
    ruleID: "vault-solvency", severity: 3, status: "active", sandbox: false, expiresAt: 0, reporter: WATCHER,
    txHash: "3NNqQ+8GZikcVWsfc5h3srRg0yhsv5fHsIwZ267QhL0=", createdAt: 18_410, autopsyID: "2", retireReason: "", parentID: "",
  },
  {
    id: "1", callerAddr: "g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem", callerPath: p.exploit, sourceHash: "ast:7f3a…c21",
    victim: p.labVault, ruleID: "vault-solvency", severity: 2, status: "active", sandbox: true, expiresAt: 18_560,
    reporter: WATCHER, txHash: "2cKsVkYKi31TA+QZtdVgGQ+MZjKsPI71fGd7rEs3yII=", createdAt: 18_360, autopsyID: "1", retireReason: "", parentID: "",
  },
]);

export const mockTrips = z.array(Trip).parse([
  { id: "3", victim: p.vaultA, ruleID: "vault-solvency", txHash: "3NNqQ+8GZikcVWsfc5h3srRg0yhsv5fHsIwZ267QhL0=", height: 18_409, reporter: WATCHER },
  { id: "2", victim: p.labVault, ruleID: "vault-solvency", txHash: "2cKsVkYKi31TA+QZtdVgGQ+MZjKsPI71fGd7rEs3yII=", height: 18_359, reporter: WATCHER },
]);

const ev = (type: FeedEvent["type"], height: number, extra: Partial<FeedEvent> = {}): FeedEvent =>
  FeedEvent.parse({
    type, realm: p.vaultA, ruleID: "vault-solvency", caller: ATTACKER,
    txHash: "3NNqQ+8GZikcVWsfc5h3srRg0yhsv5fHsIwZ267QhL0=", height,
    ts: new Date(Date.UTC(2026, 11, 17, 12, 0, height - 18_408)).toISOString(), ...extra,
  });

/** Newest first, the four-act story of SRS 15. */
export const mockFeed: FeedEvent[] = [
  ev("autopsy-attached", 18_421, { antibodyID: "2", autopsyID: "2" }),
  ev("autopsy-queued", 18_410, { antibodyID: "2" }),
  ev("publish", 18_410, { antibodyID: "2" }),
  ev("logtrip", 18_409),
  ev("trip", 18_409),
  ev("signal", 18_408),
];

export const mockAutopsies = z.array(Autopsy).parse([
  {
    id: "2", antibodyID: "2", model: "rule-based", promptVersion: "medic-v0", createdAt: 18_412, addenda: [],
    markdown: "## Summary\nTEST ONLY mock autopsy: a withdraw path rounded shares down, so a call could take value without burning shares.\n\n## Suggested fix\nRound shares to burn up, and reject zero-share withdrawals.",
  },
]);
