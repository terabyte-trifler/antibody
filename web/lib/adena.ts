// Thin, typed wrapper over Adena's injected provider (docs.adena.app/
// integrations). Every transaction is signed in the visitor's own wallet;
// the app holds no keys (C-10, FR-F-41). Pure functions over a provider
// interface so the flow is testable without the extension.

import { parseRejection, type Rejection } from "./types";

export interface AdenaResponse<T = Record<string, unknown>> {
  code: number;
  status: string; // "success" | "failure"
  type: string;
  message: string;
  data: T;
}

export interface AdenaAccount {
  address: string;
  coins: string; // e.g. "3618115104ugnot"
  chainId: string;
  status: string; // "ACTIVE" | "IN_ACTIVE"
}

export interface MsgCall {
  type: "/vm.m_call";
  value: { caller: string; send: string; pkg_path: string; func: string; args: string[] };
}

export interface AdenaProvider {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<AdenaAccount>>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  AddNetwork(n: { chainId: string; chainName: string; rpcUrl: string }): Promise<AdenaResponse>;
  DoContract(tx: { messages: MsgCall[]; memo?: string }): Promise<AdenaResponse>;
  On?(event: "changedAccount" | "changedNetwork", cb: (v: string) => void): void;
}

export function getAdena(): AdenaProvider | null {
  if (typeof window === "undefined") return null;
  return ((window as unknown as { adena?: AdenaProvider }).adena) ?? null;
}

export class WalletError extends Error {
  constructor(message: string, readonly type = "") {
    super(message);
  }
}

const ok = (r: AdenaResponse<unknown>) => r?.status === "success" || r?.code === 0;

/** ugnot parses an Adena coins string ("123ugnot,5foo") to ugnot. */
export function ugnot(coins: string): number {
  const m = /(\d+)ugnot/.exec(coins ?? "");
  return m ? Number(m[1]) : 0;
}

export interface Connected {
  address: string;
  chainId: string;
  ugnot: number;
}

/** connect establishes the site connection and moves the wallet onto the
 *  network's chain, adding it to Adena first if needed (FR-F-20). */
export async function connect(
  p: AdenaProvider,
  net: { chainId: string; chainName: string; rpc: string },
): Promise<Connected> {
  const est = await p.AddEstablish("Antibody Mission Control");
  if (!ok(est) && est.type !== "ALREADY_CONNECTED") {
    throw new WalletError(est.type === "CONNECTION_REJECTED" ? "Connection rejected in Adena." : est.message, est.type);
  }
  let acc = await p.GetAccount();
  if (!ok(acc)) throw new WalletError(acc.type === "WALLET_LOCKED" ? "Unlock Adena first." : acc.message, acc.type);
  if (acc.data.chainId !== net.chainId) {
    let sw = await p.SwitchNetwork(net.chainId);
    if (sw.type === "UNADDED_NETWORK") {
      const add = await p.AddNetwork({ chainId: net.chainId, chainName: net.chainName, rpcUrl: net.rpc });
      if (!ok(add) && add.type !== "NETWORK_ALREADY_EXISTS") throw new WalletError(add.message, add.type);
      sw = await p.SwitchNetwork(net.chainId);
    }
    if (!ok(sw) && sw.type !== "REDUNDANT_CHANGE_REQUEST") {
      throw new WalletError(`Switch Adena to ${net.chainId}: ${sw.message}`, sw.type);
    }
    acc = await p.GetAccount();
    if (!ok(acc)) throw new WalletError(acc.message, acc.type);
  }
  return { address: acc.data.address, chainId: acc.data.chainId, ugnot: ugnot(acc.data.coins) };
}

export interface CallResult {
  ok: boolean; // the transaction executed successfully
  rejected: boolean; // the visitor declined in Adena
  hash: string; // "" when Adena did not return it
  height: number; // 0 when unknown
  log: string;
  rejection: Rejection | null; // ANTIBODY:<CODE>:... from the chain error
  type: string;
}

function str(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : JSON.stringify(v);
}

/** call sends one MsgCall through Adena and normalises the answer. A
 *  reverted call is a normal outcome here, not an exception: the Lab
 *  expects ANTIBODY:INVARIANT and ANTIBODY:BLOCKED. */
export async function call(p: AdenaProvider, caller: string, pkg: string, fn: string, args: string[]): Promise<CallResult> {
  return callMany(p, caller, [{ pkg, fn, args }], "antibody lab");
}

/** callMany sends several MsgCalls in one transaction, so they succeed or
 *  revert together (e.g. Unpause plus registry.MarkActive, FR-F-30). */
export async function callMany(
  p: AdenaProvider,
  caller: string,
  calls: { pkg: string; fn: string; args: string[] }[],
  memo: string,
): Promise<CallResult> {
  const r = await p.DoContract({
    messages: calls.map((c) => ({ type: "/vm.m_call" as const, value: { caller, send: "", pkg_path: c.pkg, func: c.fn, args: c.args } })),
    memo,
  });
  return parseCall(r);
}

export function parseCall(r: AdenaResponse): CallResult {
  const d = (r?.data ?? {}) as Record<string, unknown>;
  const deliver = (d.deliverTx ?? {}) as Record<string, unknown>;
  const log = [str(d.log), str(deliver.log), str(d.error), str(deliver.error), r?.message ?? ""].filter(Boolean).join("\n");
  return {
    ok: ok(r),
    rejected: r?.type === "TRANSACTION_REJECTED",
    hash: str(d.hash),
    height: Number(d.height ?? 0) || 0,
    log,
    rejection: parseRejection(log) ?? parseRejection(str(r)),
    type: r?.type ?? "",
  };
}
