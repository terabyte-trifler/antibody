// Live T-05 check against a running node. Skipped unless GNO_LIVE_RPC and
// GNO_LIVE_NS are set, e.g. GNO_LIVE_RPC=http://127.0.0.1:26657
// GNO_LIVE_NS=g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5 npm test
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GnoClient } from "./gno";
import { Antibody, Autopsy, page, ProtectedRealm, ShieldStatus, Stats, Trip } from "./types";

const rpc = process.env.GNO_LIVE_RPC;
const ns = process.env.GNO_LIVE_NS;

describe.skipIf(!rpc || !ns)("live node (T-05)", () => {
  const c = new GnoClient(rpc!);
  const realm = `gno.land/r/${ns}/gatevictim`;
  it("reads InfoJSON through vm/qeval with the envelope intact", async () => {
    const r = await c.json(realm, "InfoJSON()", z.object({ count: z.number().int(), note: z.string() }));
    expect(r.height).toBeGreaterThan(0);
    expect(r.data.note).toBe('TEST ONLY "gate" realm');
  });
  it("reads Render() and the block height", async () => {
    expect((await c.render(realm)).startsWith("# Gate victim")).toBe(true);
    expect(await c.height()).toBeGreaterThan(0);
  });
  it("abtestvault StatusJSON matches the web ShieldStatus schema (Gno <-> TS contract)", async () => {
    const r = await c.json(`gno.land/r/${ns}/abtestvault`, "StatusJSON()", ShieldStatus);
    expect(r.data.name).toBe("abtestvault");
    expect(r.data.invariants[0].id).toBe("within-capacity");
    expect(r.data.meters[0]).toMatchObject({ id: "moves-5blk", windowBlocks: 5, limit: 20 });
  });
  describe("registry JSON getters match the web schemas (T-19 contract)", () => {
    const reg = `gno.land/r/${ns}/registry`;
    it("StatsJSON", async () => {
      const r = await c.json(reg, "StatsJSON()", Stats);
      expect(r.data.protectedRealms).toBeGreaterThanOrEqual(1);
    });
    it("RealmsJSON", async () => {
      const r = await c.json(reg, "RealmsJSON()", z.array(ProtectedRealm));
      expect(r.data.some((x) => x.name === "abtestvault")).toBe(true);
    });
    it("ListAntibodiesJSON + GetAntibodyJSON + GetAutopsyJSON", async () => {
      const list = await c.json(reg, "ListAntibodiesJSON(0)", page(Antibody));
      expect(list.data.items.length).toBeGreaterThan(0);
      const first = list.data.items[list.data.items.length - 1];
      const one = await c.json(reg, `GetAntibodyJSON("${first.id}")`, Antibody);
      expect(one.data.id).toBe(first.id);
      if (one.data.autopsyID) {
        const au = await c.json(reg, `GetAutopsyJSON("${one.data.autopsyID}")`, Autopsy);
        expect(au.data.antibodyID).toBe(first.id);
      }
      const missing = await c.json(reg, `GetAntibodyJSON("999999")`, z.null());
      expect(missing.data).toBeNull();
    });
    it("ListTripsJSON", async () => {
      const r = await c.json(reg, "ListTripsJSON(0)", page(Trip));
      expect(r.data.total).toBeGreaterThanOrEqual(r.data.items.length);
    });
  });
});
