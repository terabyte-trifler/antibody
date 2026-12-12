import { describe, expect, it } from "vitest";
import { herdMetrics, incidents, percentile, subscribesTo } from "./herd";
import type { Antibody, ProtectedRealm, ShieldStatus, Trip } from "./types";

const REG = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/registry";
const A = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
const V = "gno.land/r/x/vault";

const ab = (id: string, txHash: string, createdAt: number, extra: Partial<Antibody> = {}): Antibody => ({
  id, callerAddr: A, callerPath: "", sourceHash: "", victim: V, ruleID: "r", severity: 1, status: "active",
  sandbox: false, expiresAt: 0, reporter: A, txHash, createdAt, autopsyID: "", retireReason: "", parentID: "", ...extra,
});
const trip = (id: string, txHash: string, height: number): Trip => ({ id, victim: V, ruleID: "r", txHash, height, reporter: A });

describe("subscribesTo", () => {
  it("needs the registry import and Subscribe(..., x.IsBlocked, ...)", () => {
    const src = `import (\n\t"${REG}"\n)\nfunc init() { shield.Subscribe("antibody", registry.IsBlocked, 1) }`;
    expect(subscribesTo(src, REG)).toBe(true);
    expect(subscribesTo(src.replace(REG, "gno.land/r/other/registry"), REG)).toBe(false);
    expect(subscribesTo(`import "${REG}"\n// shield.Subscribe disabled`, REG)).toBe(false);
    expect(subscribesTo(`import reg "${REG}"\nfunc init() { s.Subscribe( "a" , reg.IsBlocked, 2) }`, REG)).toBe(true);
  });
});

describe("percentile", () => {
  it("uses nearest rank", () => {
    expect(percentile([], 50)).toBeNull();
    expect(percentile([5, 1, 3], 50)).toBe(3);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 90)).toBe(9);
    expect(percentile([2], 90)).toBe(2);
  });
});

describe("incidents", () => {
  it("pairs antibodies with the trip of the same attack tx, newest first", () => {
    const inc = incidents(
      [ab("1", "t1", 102), ab("2", "t2", 205), ab("3", "t2", 206, { parentID: "2" }), ab("4", "nope", 300)],
      [trip("1", "t1", 100), trip("2", "t2", 203)],
    );
    expect(inc.map((i) => [i.antibodyID, i.blocks])).toEqual([["2", 2], ["1", 2]]);
  });
});

describe("herdMetrics", () => {
  it("counts coverage, latency and effectiveness", () => {
    const realm = (path: string): ProtectedRealm => ({ path, name: path, owner: A, enrolledAt: 1, status: "active", lab: false, lastTripID: "", blockedCalls: 0, reporters: [] });
    const st = { invariants: [{ id: "i", enabled: true, lastResult: "pass" }], meters: [] } as unknown as ShieldStatus;
    const m = herdMetrics({
      realms: [realm("a"), realm("b"), realm("c")],
      status: { a: st, b: { ...st, invariants: [] } },
      subscribed: { a: true, b: false },
      antibodies: [ab("1", "t1", 103, { status: "retired" }), ab("2", "t2", 210), ab("3", "x", 211, { parentID: "2" })],
      totalAntibodies: 9,
      trips: [trip("1", "t1", 100), trip("2", "t2", 209)],
      blockedCalls: 4,
    });
    expect(m).toMatchObject({
      enrolled: 3, guarded: 1, subscribed: 1, subscriptionUnknown: 1, medianBlocks: 1, p90Blocks: 3,
      activeAntibodies: 2, totalAntibodies: 9, variantsCaught: 1, blockedCalls: 4,
    });
  });
});
