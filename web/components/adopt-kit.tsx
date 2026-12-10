"use client";

// /adopt interactive part (FR-F-15, FR-F-32): the quick-start with the
// visitor's address and realm name filled in, copy buttons, and an
// Adena-signed Enroll for a realm in the visitor's own namespace.
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { call, connect, getAdena, type CallResult } from "@/lib/adena";
import { commands, quickstart, realmPath, validName } from "@/lib/adopt";
import { realmHref } from "./antibody-table";
import { getNetwork, paths } from "@/lib/network";

function Copy({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1500);
      }}
      className="rounded border border-line px-2 py-0.5 text-xs text-muted hover:text-fg"
    >
      {done ? "Copied" : "Copy"}
    </button>
  );
}

function Code({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded border border-line bg-panel">
      <div className="flex items-center justify-between border-b border-line px-3 py-1.5 text-xs text-muted">
        <span>{title}</span>
        <Copy text={text} />
      </div>
      <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed">{text}</pre>
    </div>
  );
}

export function AdoptKit() {
  const net = useMemo(() => getNetwork(), []);
  const p = paths(net);
  const [owner, setOwner] = useState("");
  const [name, setName] = useState("myvault");
  const [display, setDisplay] = useState("My Vault");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<CallResult | null>(null);

  const nameOk = validName(name);
  const input = { owner, name: nameOk ? name : "myvault" };
  const path = realmPath(input);
  const cmd = commands(net, input, display || name);
  const [hasAdena, setHasAdena] = useState(false);
  useEffect(() => setHasAdena(getAdena() !== null), []);

  const onConnect = async () => {
    const a = getAdena();
    if (!a) return;
    setErr("");
    try {
      setOwner((await connect(a, { chainId: net.chainId, chainName: net.chainName, rpc: net.rpc })).address);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  const onEnroll = async () => {
    const a = getAdena();
    if (!a || !owner) return;
    setBusy(true);
    setErr("");
    setRes(null);
    try {
      const r = await call(a, owner, p.registry, "Enroll", [path, display || name]);
      if (r.rejected) setErr("You declined the transaction in Adena.");
      else setRes(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="grid gap-3 rounded border border-line bg-panel p-4 text-sm sm:grid-cols-3">
        <label className="space-y-1">
          <span className="text-xs text-muted">Your address (namespace)</span>
          <div className="flex gap-2">
            <input value={owner} onChange={(e) => setOwner(e.target.value.trim())} placeholder="g1…" className="w-full rounded border border-line bg-transparent px-2 py-1 font-mono text-xs" />
            {hasAdena && (
              <button type="button" onClick={onConnect} className="shrink-0 rounded border border-line px-2 text-xs hover:text-fg">
                Adena
              </button>
            )}
          </div>
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">Realm name</span>
          <input value={name} onChange={(e) => setName(e.target.value.trim())} className="w-full rounded border border-line bg-transparent px-2 py-1 font-mono text-xs" />
          {!nameOk && <span className="text-xs text-warn">lowercase letters, digits and _, starting with a letter</span>}
        </label>
        <label className="space-y-1">
          <span className="text-xs text-muted">Display name</span>
          <input value={display} maxLength={64} onChange={(e) => setDisplay(e.target.value)} className="w-full rounded border border-line bg-transparent px-2 py-1 text-xs" />
        </label>
        {err && <p className="text-warn sm:col-span-3">{err}</p>}
      </section>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">1 · Guard your realm</h2>
        <p className="text-sm text-muted">
          Create a Shield, declare what must always hold, subscribe to the registry, and wrap each state-changing function in{" "}
          <code className="font-mono">shield.Guard</code>. Export <code className="font-mono">Trip</code>, <code className="font-mono">Unpause</code> and{" "}
          <code className="font-mono">StatusJSON</code> so the watcher can pause you and Mission Control can show you.
        </p>
        <Code title={`${name || "myvault"}/realm.gno`} text={quickstart(net, input)} />
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">2 · Deploy it</h2>
        <Code title="gnokey" text={cmd.deploy} />
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">3 · Enrol it in the registry</h2>
        <p className="text-sm text-muted">
          Only the namespace owner (the address in the path), the realm itself or the registry admin may enrol{" "}
          <code className="font-mono break-all">{path}</code>.
        </p>
        <Code title="gnokey" text={cmd.enroll} />
        {hasAdena && (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <button
              type="button"
              disabled={!owner || !nameOk || busy}
              onClick={onEnroll}
              className="rounded bg-accent px-3 py-1.5 font-medium text-black disabled:opacity-40"
            >
              {busy ? "Waiting for Adena…" : "Or enrol with Adena"}
            </button>
            {res?.ok && (
              <span>
                Enrolled{res.hash && <> in tx <a className="font-mono text-accent underline" href={net.explorerTx(res.hash)}>{res.hash.slice(0, 10)}…</a></>}.{" "}
                <Link className="text-accent underline" href={realmHref(path)}>
                  Open the realm page
                </Link>
              </span>
            )}
            {res && !res.ok && <span className="text-warn">{(res.log.match(/registry: [^\n]*/) ?? [res.log || res.type])[0]}</span>}
          </div>
        )}
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">4 · Optional: trust only this watcher</h2>
        <p className="text-sm text-muted">
          By default any registry reporter may trip your realm and publish antibodies about it. Pin it to the Antibody watcher (
          <code className="font-mono">{net.guardian}</code>) to narrow that.
        </p>
        <Code title="gnokey" text={cmd.trust} />
      </div>
    </div>
  );
}
