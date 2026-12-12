import { describe, expect, it } from "vitest";
import { call, connect, parseCall, ugnot, type AdenaProvider, type AdenaResponse } from "./adena";
import { latestAutopsy, problems, resetIn, visitorBlocks, type LabState } from "./lab";
import type { Antibody, ShieldStatus } from "./types";

const res = (type: string, data: Record<string, unknown> = {}, status = "success", code = 0): AdenaResponse => ({ code, status, type, message: type, data });
const fail = (type: string, code = 4001, data: Record<string, unknown> = {}) => res(type, data, "failure", code);

function fake(chain: string, opts: { added?: boolean; establish?: AdenaResponse; contract?: AdenaResponse } = {}) {
  const calls: string[] = [];
  let current = chain;
  let added = opts.added ?? true;
  const p: AdenaProvider = {
    AddEstablish: async () => (calls.push("establish"), opts.establish ?? res("CONNECTION_SUCCESS")),
    GetAccount: async () => (calls.push("account"), res("GET_ACCOUNT", { address: "g1visitor", coins: "5000000ugnot", chainId: current, status: "ACTIVE" }) as AdenaResponse<never>),
    SwitchNetwork: async (id) => {
      calls.push(`switch:${id}`);
      if (!added) return fail("UNADDED_NETWORK");
      current = id;
      return res("SWITCH_NETWORK_SUCCESS", { chainId: id });
    },
    AddNetwork: async (n) => (calls.push(`add:${n.chainId}:${n.rpcUrl}`), (added = true), res("ADD_NETWORK_SUCCESS")),
    DoContract: async (tx) => (calls.push(`call:${tx.messages[0].value.pkg_path}.${tx.messages[0].value.func}(${tx.messages[0].value.args})`), opts.contract ?? res("TRANSACTION_SUCCESS", { hash: "H=", height: "12" })),
  };
  return { p, calls };
}

const net = { chainId: "onyx-1", chainName: "Onyx", rpc: "https://rpc" };

describe("Adena connect (FR-F-20)", () => {
  it("switches network, adding it first when unknown", async () => {
    const f = fake("gnoland-1", { added: false });
    const c = await connect(f.p, net);
    expect(c).toEqual({ address: "g1visitor", chainId: "onyx-1", ugnot: 5_000_000 });
    expect(f.calls).toEqual(["establish", "account", "switch:onyx-1", "add:onyx-1:https://rpc", "switch:onyx-1", "account"]);
  });
  it("accepts ALREADY_CONNECTED, rejects a declined connection", async () => {
    await expect(connect(fake("onyx-1", { establish: fail("ALREADY_CONNECTED") }).p, net)).resolves.toBeTruthy();
    await expect(connect(fake("onyx-1", { establish: fail("CONNECTION_REJECTED", 4000) }).p, net)).rejects.toThrow(/rejected/);
  });
  it("parses coins", () => {
    expect(ugnot("12ugnot,3foo")).toBe(12);
    expect(ugnot("")).toBe(0);
  });
});

describe("Adena call results", () => {
  it("sends one /vm.m_call and reads hash and height", async () => {
    const f = fake("onyx-1");
    const r = await call(f.p, "g1visitor", "gno.land/r/ns/exploit", "Attack", ["gno.land/r/ns/labvault"]);
    expect(f.calls).toEqual(["call:gno.land/r/ns/exploit.Attack(gno.land/r/ns/labvault)"]);
    expect(r).toMatchObject({ ok: true, hash: "H=", height: 12, rejection: null });
  });
  it("finds the ANTIBODY code in a failed tx, with or without hash", () => {
    const r = parseCall(fail("TRANSACTION_FAILED", 4001, { hash: "X=", height: "40", log: "VM panic: ANTIBODY:INVARIANT:vault-solvency:post-call check failed\nstack..." }));
    expect(r).toMatchObject({ ok: false, rejected: false, hash: "X=", height: 40 });
    expect(r.rejection).toEqual({ code: "INVARIANT", ruleID: "vault-solvency", detail: "post-call check failed" });
    const b = parseCall({ ...fail("TRANSACTION_FAILED"), message: "failed: ANTIBODY:BLOCKED:17:caller has antibody" });
    expect(b.rejection?.code).toBe("BLOCKED");
    expect(b.hash).toBe("");
    expect(parseCall(fail("TRANSACTION_REJECTED", 4000)).rejected).toBe(true);
  });
});

const status = (state: "active" | "paused", lastTripHeight: number): ShieldStatus => ({
  name: "x", state, owner: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5", guardian: "", invariants: [], meters: [], tripCount: 1, lastTripReason: "", lastTripHeight,
});
const ab = (o: Partial<Antibody>): Antibody => ({
  id: "1", callerAddr: "g1visitor", callerPath: "", sourceHash: "", victim: "gno.land/r/ns/labvault", ruleID: "r", severity: 2, status: "active",
  sandbox: true, expiresAt: 300, reporter: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5", txHash: "", createdAt: 100, autopsyID: "", retireReason: "", parentID: "", ...o,
});

describe("Lab state (FR-F-23..25)", () => {
  const labs = ["gno.land/r/ns/labvault", "gno.land/r/ns/lablend"];
  it("counts down the lab reset", () => {
    expect(resetIn(status("paused", 100), 110, 20)).toBe(10);
    expect(resetIn(status("paused", 100), 130, 20)).toBe(0);
    expect(resetIn(status("active", 100), 110, 20)).toBe(0);
    expect(resetIn(null, 110, 20)).toBe(0);
  });
  it("lists only the visitor's live sandbox blocks on lab realms", () => {
    const all = [ab({ id: "1" }), ab({ id: "2", expiresAt: 150 }), ab({ id: "3", status: "retired" }), ab({ id: "4", victim: "gno.land/r/ns/vaulta" }), ab({ id: "5", callerAddr: "g1other" })];
    expect(visitorBlocks(all, "g1visitor", labs, 200).map((a) => a.id)).toEqual(["1"]);
  });
  it("picks the newest lab autopsy", () => {
    expect(latestAutopsy([ab({ autopsyID: "3", createdAt: 5 }), ab({ autopsyID: "9", createdAt: 7 }), ab({ autopsyID: "" , createdAt: 9})], labs)).toBe("9");
  });
  it("explains why the lab is not ready", () => {
    const s: LabState = {
      height: 1, exploit: "gno.land/r/ns/exploit", exploitDeployed: false, visitor: [], latestAutopsyID: "",
      vault: { path: labs[0], realm: null, status: null, resetIn: 0 },
      lend: { path: labs[1], realm: { path: labs[1], name: "L", owner: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5", enrolledAt: 1, status: "active", lab: false, lastTripID: "", blockedCalls: 0, reporters: [] }, status: null, resetIn: 0 },
    };
    expect(problems(s)).toEqual([
      "Exploit realm gno.land/r/ns/exploit is not deployed on this network.",
      `Lab Vault (${labs[0]}) is not enrolled in the registry.`,
      "Lab Lend is enrolled but not flagged as a lab realm (SetLab).",
    ]);
  });
});

describe("callMany", () => {
  it("sends every call as one transaction, in order", async () => {
    const { callMany } = await import("./adena");
    let sent: unknown = null;
    const p = {
      DoContract: async (tx: unknown) => {
        sent = tx;
        return { code: 0, status: "success", type: "TRANSACTION_SUCCESS", message: "", data: { hash: "h", height: 7 } };
      },
    } as unknown as import("./adena").AdenaProvider;
    const r = await callMany(p, "g1x", [{ pkg: "gno.land/r/a/v", fn: "Unpause", args: [] }, { pkg: "gno.land/r/a/registry", fn: "MarkActive", args: ["gno.land/r/a/v"] }], "owner");
    expect(r).toMatchObject({ ok: true, hash: "h", height: 7 });
    expect(sent).toEqual({
      memo: "owner",
      messages: [
        { type: "/vm.m_call", value: { caller: "g1x", send: "", pkg_path: "gno.land/r/a/v", func: "Unpause", args: [] } },
        { type: "/vm.m_call", value: { caller: "g1x", send: "", pkg_path: "gno.land/r/a/registry", func: "MarkActive", args: ["gno.land/r/a/v"] } },
      ],
    });
  });
});
