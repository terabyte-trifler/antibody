// Live T-05 check against a running node. Skipped unless GNO_LIVE_RPC and
// GNO_LIVE_NS are set, e.g. GNO_LIVE_RPC=http://127.0.0.1:26657
// GNO_LIVE_NS=g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5 npm test
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { GnoClient } from "./gno";
import { ShieldStatus } from "./types";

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
});
