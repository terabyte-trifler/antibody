"use client";

// Attack Lab runner (FR-F-20..24). Four Adena-signed MsgCalls from the
// visitor's own wallet, the watcher's SSE feed for the response, and
// /api/lab polling as the fallback when the feed is offline (FR-F-05).
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { call, connect, getAdena, WalletError, type CallResult, type Connected } from "@/lib/adena";
import { problems, type LabState } from "@/lib/lab";
import { getNetwork, paths } from "@/lib/network";
import { FeedEvent } from "@/lib/types";

type Phase = "idle" | "running" | "done" | "error";

interface Attempt {
  phase: Phase;
  result?: CallResult;
  at?: number; // wall clock when the wallet answered
  height?: number; // block of the tx (Adena's, or the watcher's signal event)
  hash?: string;
  note?: string;
}

const short = (h: string) => (h.length > 14 ? `${h.slice(0, 8)}…${h.slice(-4)}` : h);

export function LabRunner({ initial }: { initial: LabState }) {
  const net = useMemo(() => getNetwork(), []);
  const p = useMemo(() => paths(net), [net]);
  const [lab, setLab] = useState<LabState>(initial);
  const [wallet, setWallet] = useState<Connected | null>(null);
  const [walletErr, setWalletErr] = useState("");
  const [connecting, setConnecting] = useState(false);
  const [hasAdena, setHasAdena] = useState<boolean | null>(null);
  const [attack, setAttack] = useState<Attempt>({ phase: "idle" });
  const [retry, setRetry] = useState<Attempt>({ phase: "idle" });
  const [events, setEvents] = useState<FeedEvent[]>([]);
  const [feedLive, setFeedLive] = useState(false);

  useEffect(() => setHasAdena(getAdena() !== null), []);

  const refresh = useCallback(async () => {
    try {
      const r = await fetch(`/api/lab${wallet ? `?addr=${wallet.address}` : ""}`, { cache: "no-store" });
      if (r.ok) setLab(await r.json());
    } catch {
      /* keep the last state */
    }
  }, [wallet]);

  // Poll the chain every 3 s (FR-F-23 reset countdown, FR-F-05 fallback).
  useEffect(() => {
    refresh();
    const t = setInterval(refresh, 3000);
    return () => clearInterval(t);
  }, [refresh]);

  // Watcher feed, filtered to this visitor and the lab realms.
  useEffect(() => {
    if (!net.watcherUrl) return;
    const es = new EventSource(`${net.watcherUrl.replace(/\/$/, "")}/events`);
    const seen = new Set<string>();
    const on = (m: MessageEvent<string>) => {
      let e;
      try {
        e = FeedEvent.safeParse(JSON.parse(m.data));
      } catch {
        return;
      }
      if (!e.success) return;
      const k = `${e.data.type}|${e.data.txHash}|${e.data.height}|${e.data.antibodyID ?? ""}`;
      if (seen.has(k)) return;
      seen.add(k);
      setEvents((prev) => [...prev, e.data].slice(-200));
    };
    for (const t of ["signal", "trip", "logtrip", "publish", "autopsy-queued", "autopsy-attached", "lab-reset"]) {
      es.addEventListener(t, on as EventListener);
    }
    es.onopen = () => setFeedLive(true);
    es.onerror = () => setFeedLive(es.readyState === EventSource.OPEN);
    return () => es.close();
  }, [net.watcherUrl]);

  useEffect(() => {
    const a = getAdena();
    a?.On?.("changedAccount", () => setWallet(null));
    a?.On?.("changedNetwork", () => setWallet(null));
  }, []);

  const onConnect = async () => {
    const a = getAdena();
    if (!a) return;
    setConnecting(true);
    setWalletErr("");
    try {
      setWallet(await connect(a, { chainId: net.chainId, chainName: net.chainName, rpc: net.rpc }));
    } catch (e) {
      setWalletErr(e instanceof WalletError || e instanceof Error ? e.message : String(e));
    } finally {
      setConnecting(false);
    }
  };

  const run = async (target: string, set: (a: Attempt) => void) => {
    const a = getAdena();
    if (!a || !wallet) return;
    set({ phase: "running" });
    try {
      const r = await call(a, wallet.address, lab.exploit, net.lab.exploitFn, [target]);
      if (r.rejected) {
        set({ phase: "idle", note: "You declined the transaction in Adena." });
        return;
      }
      set({ phase: r.ok || r.rejection ? "done" : "error", result: r, at: Date.now(), height: r.height || undefined, hash: r.hash || undefined, note: r.ok || r.rejection ? undefined : r.log || r.type });
      refresh();
    } catch (e) {
      set({ phase: "error", note: e instanceof Error ? e.message : String(e) });
    }
  };

  // Facts for this visitor's run, from the feed (preferred) or the chain.
  const mine = events.filter((e) => wallet && e.caller === wallet.address);
  const signal = mine.find((e) => e.type === "signal" && e.realm === p.labVault);
  const attackHeight = attack.height ?? signal?.height;
  const attackHash = attack.hash ?? signal?.txHash;
  const after = (e: FeedEvent) => attackHeight === undefined || e.height >= attackHeight;
  const trip = mine.find((e) => e.type === "trip" && e.realm === p.labVault && after(e));
  const publish = mine.find((e) => e.type === "publish" && e.realm === p.labVault && e.antibodyID && after(e));
  const polledAb = lab.visitor.find((a) => a.victim === p.labVault && (attackHeight === undefined || a.createdAt >= attackHeight));
  const antibodyID = publish?.antibodyID ?? polledAb?.id;
  const autopsyEv = events.find((e) => e.type === "autopsy-attached" && antibodyID && e.antibodyID === antibodyID);
  const autopsyID = autopsyEv?.autopsyID ?? (polledAb?.autopsyID || undefined);
  const block = lab.visitor[0];

  const blockers = problems(lab);
  const vaultPaused = lab.vault.status?.state === "paused" || lab.vault.realm?.status === "paused";
  const lowBalance = wallet !== null && wallet.ugnot < net.lab.minUgnot;
  const canAttack = wallet && !lowBalance && blockers.length === 0 && !vaultPaused && attack.phase !== "running";
  const canRetry = wallet && antibodyID && retry.phase !== "running";

  const since = (h?: number, at?: number) => {
    const parts: string[] = [];
    if (h !== undefined && attackHeight !== undefined) parts.push(`+${h - attackHeight} blk`);
    if (at !== undefined && attack.at !== undefined) parts.push(`+${((at - attack.at) / 1000).toFixed(1)} s`);
    return parts.join(" · ");
  };
  const tx = (hash?: string) =>
    hash ? (
      <a className="font-mono text-accent underline" href={net.explorerTx(hash)} target="_blank" rel="noopener noreferrer">
        {short(hash)}
      </a>
    ) : null;
  const ts = (e?: FeedEvent) => (e ? Date.parse(e.ts) : undefined);

  return (
    <div className="space-y-6">
      <section className="rounded border border-line bg-panel p-4">
        <h2 className="text-sm font-semibold">0 · Wallet</h2>
        {hasAdena === false && (
          <p className="mt-2 text-sm">
            Install the{" "}
            <a className="text-accent underline" href="https://adena.app" target="_blank" rel="noopener noreferrer">
              Adena wallet
            </a>{" "}
            extension, then reload this page.
          </p>
        )}
        {hasAdena && !wallet && (
          <button onClick={onConnect} disabled={connecting} className="mt-2 rounded bg-accent px-3 py-1.5 text-sm font-medium text-black disabled:opacity-50">
            {connecting ? "Connecting…" : `Connect Adena (${net.chainId})`}
          </button>
        )}
        {walletErr && <p className="mt-2 text-sm text-warn">{walletErr}</p>}
        {wallet && (
          <p className="mt-2 break-all text-sm">
            Connected as <span className="font-mono">{wallet.address}</span> on <span className="font-mono">{wallet.chainId}</span>,{" "}
            {(wallet.ugnot / 1e6).toFixed(2)} GNOT.
            {lowBalance && (
              <span className="text-warn">
                {" "}
                You need at least {(net.lab.minUgnot / 1e6).toFixed(1)} GNOT for gas.{" "}
                {net.faucet && (
                  <a className="underline" href={net.faucet} target="_blank" rel="noopener noreferrer">
                    Get some from the faucet
                  </a>
                )}
              </span>
            )}
          </p>
        )}
        {block && (
          <p className="mt-2 rounded border border-warn/40 bg-warn/10 p-2 text-sm">
            ⛔ This address is blocked on the lab realms by sandbox antibody #{block.id}
            {block.expiresAt > 0 ? ` until block ${block.expiresAt} (${Math.max(0, block.expiresAt - lab.height)} blocks from now)` : ""}. It
            never affects any realm outside the lab (FR-R-18).
          </p>
        )}
      </section>

      <ol className="space-y-3">
        <Step n={1} title="Attack Lab Vault through the exploit realm" state={attack.phase}>
          <p className="break-all text-muted">
            Calls <code className="font-mono">{lab.exploit.replace(/^gno\.land/, "")}.{net.lab.exploitFn}(&quot;{p.labVault}&quot;)</code> from your wallet.
          </p>
          {vaultPaused && (
            <p className="text-warn">
              Lab Vault is paused from another run; the watcher resets it in about {lab.vault.resetIn} blocks.
              {lab.latestAutopsyID && (
                <>
                  {" "}
                  Meanwhile, read <Link className="underline" href={`/autopsy/${lab.latestAutopsyID}`}>the latest lab autopsy</Link>.
                </>
              )}
            </p>
          )}
          <button disabled={!canAttack} onClick={() => run(p.labVault, setAttack)} className="rounded bg-accent px-3 py-1.5 font-medium text-black disabled:opacity-40">
            {attack.phase === "running" ? "Waiting for Adena…" : "Run the attack"}
          </button>
          {attack.note && <p className="text-warn">{attack.note}</p>}
          {(attackHash || attackHeight) && (
            <p>
              tx {tx(attackHash) ?? "(hash from the watcher pending)"} · block {attackHeight ?? "?"}
            </p>
          )}
        </Step>

        <Step n={2} title="The guard reverts it: ANTIBODY:INVARIANT" state={attack.result ? (attack.result.rejection ? "done" : "error") : "idle"}>
          {attack.result?.rejection ? (
            <p>
              Reverted with <code className="font-mono text-warn">ANTIBODY:{attack.result.rejection.code}:{attack.result.rejection.ruleID}</code>
              {attack.result.rejection.detail && <> ({attack.result.rejection.detail})</>}. Nothing moved: the whole transaction rolled back.
              {attack.result.rejection.code === "BLOCKED" && " Your address was already blocked by an earlier run."}
            </p>
          ) : attack.result?.ok ? (
            <p className="text-warn">The call succeeded: the lab realm did not catch it. Check that it is the guarded lab copy.</p>
          ) : (
            <p className="text-muted">Waiting for step 1.</p>
          )}
        </Step>

        <Step n={3} title="The watcher trips the realm and publishes a sandbox antibody" state={antibodyID ? "done" : attack.result ? "running" : "idle"}>
          <ul className="space-y-1">
            <li>
              Trip: {trip ? <>tx {tx(trip.txHash)} · block {trip.height} · {since(trip.height, ts(trip))}</> : lab.vault.status?.state === "paused" && attack.result ? "realm paused" : "…"}
            </li>
            <li>
              Antibody:{" "}
              {antibodyID ? (
                <>
                  #{antibodyID}
                  {publish && <> · tx {tx(publish.txHash)} · block {publish.height} · {since(publish.height, ts(publish))}</>}
                  {polledAb?.expiresAt ? <> · sandbox, expires at block {polledAb.expiresAt}</> : null}
                </>
              ) : (
                "…"
              )}
            </li>
          </ul>
          {!feedLive && net.watcherUrl && <p className="text-muted">Live feed offline; reading the registry every 3 s instead.</p>}
        </Step>

        <Step n={4} title="Retry against Lab Lend: ANTIBODY:BLOCKED" state={retry.phase === "done" ? (retry.result?.rejection?.code === "BLOCKED" ? "done" : "error") : retry.phase}>
          <p className="text-muted">A different protocol that subscribes to the registry rejects you before its code runs.</p>
          <button disabled={!canRetry} onClick={() => run(p.labLend, setRetry)} className="rounded bg-accent px-3 py-1.5 font-medium text-black disabled:opacity-40">
            {retry.phase === "running" ? "Waiting for Adena…" : "Retry on Lab Lend"}
          </button>
          {retry.note && <p className="text-warn">{retry.note}</p>}
          {retry.result && (
            <p>
              {retry.result.rejection ? (
                <>
                  Rejected with <code className="font-mono text-warn">ANTIBODY:{retry.result.rejection.code}:{retry.result.rejection.ruleID}</code>
                </>
              ) : retry.result.ok ? (
                "The call succeeded: Lab Lend did not block you."
              ) : (
                "Failed without an Antibody code."
              )}
              {retry.hash && <> · tx {tx(retry.hash)}</>}
              {retry.height && <> · block {retry.height} · {since(retry.height, retry.at)}</>}
            </p>
          )}
          <p>
            Autopsy:{" "}
            {autopsyID ? (
              <Link className="text-accent underline" href={`/autopsy/${autopsyID}`}>
                read autopsy #{autopsyID}
              </Link>
            ) : antibodyID ? (
              "the Medic is writing it…"
            ) : (
              "…"
            )}
          </p>
        </Step>
      </ol>
    </div>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: Phase; children: React.ReactNode }) {
  const mark = { idle: "○", running: "◐", done: "✓", error: "!" }[state];
  const label = { idle: "pending", running: "in progress", done: "done", error: "check" }[state];
  return (
    <li className="rounded border border-line bg-panel p-4">
      <h3 className="flex items-center gap-2 text-sm font-semibold">
        <span aria-hidden className={state === "done" ? "text-accent" : state === "error" ? "text-warn" : "text-muted"}>
          {mark}
        </span>
        {n} · {title}
        <span className="sr-only">({label})</span>
      </h3>
      <div className="mt-2 space-y-2 text-sm">{children}</div>
    </li>
  );
}
