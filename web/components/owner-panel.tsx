"use client";
// Owner actions (FR-F-30, FR-F-31). Every action is an Adena-signed call
// from the connected wallet; the chain enforces who may do what, and this
// panel only hides buttons the connected address cannot use.
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { callMany, connect, getAdena, WalletError, type CallResult, type Connected } from "../lib/adena";
import { getNetwork, paths } from "../lib/network";
import { shortAddr } from "../lib/format";

export interface OwnerPanelProps {
  realmPath: string;
  shieldOwner?: string; // may Unpause (FR-G-04)
  paused?: boolean;
  retirers: string[]; // victim owner and registry admin may Retire (FR-R-15)
  antibodies: { id: string; status: string }[];
}

type Outcome = { label: string; r: CallResult } | { label: string; error: string };

export function OwnerPanel({ realmPath, shieldOwner, paused, retirers, antibodies }: OwnerPanelProps) {
  const net = useMemo(() => getNetwork(), []);
  const registry = useMemo(() => paths(net).registry, [net]);
  const router = useRouter();
  const [wallet, setWallet] = useState<Connected | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});

  const active = antibodies.filter((a) => a.status === "active");
  const canUnpause = !!wallet && !!paused && wallet.address === shieldOwner;
  const canRetire = !!wallet && retirers.includes(wallet.address) && active.length > 0;
  if (net.name === "mock") return null;

  async function doConnect() {
    const a = getAdena();
    if (!a) return setErr("Adena is not installed. Install it from adena.app to use owner actions.");
    setBusy("connect");
    setErr("");
    try {
      setWallet(await connect(a, { chainId: net.chainId, chainName: net.chainName, rpc: net.rpc }));
    } catch (e) {
      setErr(e instanceof WalletError || e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  async function send(label: string, calls: { pkg: string; fn: string; args: string[] }[]) {
    const a = getAdena();
    if (!a || !wallet) return;
    setBusy(label);
    setOutcome(null);
    try {
      const r = await callMany(a, wallet.address, calls, "antibody owner action");
      setOutcome({ label, r });
      if (r.ok) router.refresh();
    } catch (e) {
      setOutcome({ label, error: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy("");
    }
  }

  return (
    <section aria-label="Owner actions" className="space-y-3 rounded-lg border border-line bg-panel p-4 text-sm">
      <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">Owner actions</h2>
      {!wallet ? (
        <div className="space-y-2">
          <p className="text-xs text-muted">Realm owners can unpause and retire antibodies here. Calls are signed in your own Adena wallet.</p>
          <button onClick={doConnect} disabled={busy !== ""} className="rounded border border-line px-3 py-1.5 hover:border-accent disabled:opacity-40">
            {busy === "connect" ? "Connecting…" : "Connect Adena"}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">
          Connected as <span className="font-mono" title={wallet.address}>{shortAddr(wallet.address)}</span>.
          {!canUnpause && !canRetire && " This address has no owner actions on this realm right now."}
        </p>
      )}
      {err && <p role="alert" className="text-xs text-bad">{err}</p>}

      {canUnpause && (
        <div className="space-y-1">
          <button
            onClick={() => send("unpause", [{ pkg: realmPath, fn: "Unpause", args: [] }, { pkg: registry, fn: "MarkActive", args: [realmPath] }])}
            disabled={busy !== ""}
            className="rounded bg-accent px-3 py-1.5 font-medium text-black disabled:opacity-40"
          >
            {busy === "unpause" ? "Waiting for Adena…" : "Unpause realm"}
          </button>
          <p className="text-xs text-muted">
            One transaction: <code className="font-mono">Unpause()</code> on the realm and <code className="font-mono">MarkActive</code> in the registry. Review the trip first.
          </p>
        </div>
      )}

      {canRetire && (
        <div className="space-y-2">
          <p className="text-xs text-muted">Retire an antibody you believe is a false positive. The reason is public and counts against the reporter.</p>
          {active.map((a) => {
            const reason = reasons[a.id] ?? "";
            const valid = reason.trim().length > 0 && reason.length <= 256;
            return (
              <div key={a.id} className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">#{a.id}</span>
                <input
                  aria-label={`Reason for retiring antibody ${a.id}`}
                  value={reason}
                  maxLength={256}
                  onChange={(e) => setReasons({ ...reasons, [a.id]: e.target.value })}
                  placeholder="Reason (required)"
                  className="min-w-0 flex-1 rounded border border-line bg-panel-2 px-2 py-1 text-xs"
                />
                <button
                  onClick={() => send(`retire-${a.id}`, [{ pkg: registry, fn: "Retire", args: [a.id, reason.trim()] }])}
                  disabled={busy !== "" || !valid}
                  className="rounded border border-line px-2 py-1 text-xs hover:border-bad disabled:opacity-40"
                >
                  {busy === `retire-${a.id}` ? "Waiting…" : "Retire"}
                </button>
              </div>
            );
          })}
        </div>
      )}

      {outcome && (
        <p role="status" className={`break-all text-xs ${"r" in outcome && outcome.r.ok ? "text-ok" : "text-bad"}`}>
          {"error" in outcome
            ? `${outcome.label} failed: ${outcome.error}`
            : outcome.r.ok
              ? <>Done{outcome.r.hash && <> · <a className="underline" href={net.explorerTx(outcome.r.hash)} target="_blank" rel="noopener noreferrer">tx</a></>}{outcome.r.height ? ` at #${outcome.r.height}` : ""}.</>
              : outcome.r.rejected
                ? "Declined in Adena."
                : `Failed on chain: ${outcome.r.log.split("\n")[0] || outcome.r.type}`}
        </p>
      )}
    </section>
  );
}
