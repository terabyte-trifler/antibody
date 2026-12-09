"use client";

import { useEffect, useState } from "react";

/**
 * Live block height (SRS 16 phase 1, FR-F-10). Polls the node's /status
 * every 2 s; with no RPC (mock preset) or when the node is unreachable it
 * keeps the server-rendered height and says so.
 */
export function BlockTicker({ rpc, initial }: { rpc: string; initial: number }) {
  const [height, setHeight] = useState(initial);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!rpc) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`${rpc}/status`, { cache: "no-store" });
        const h = Number((await res.json())?.result?.sync_info?.latest_block_height);
        if (!stop && Number.isFinite(h) && h > 0) {
          setHeight(h);
          setLive(true);
        }
      } catch {
        if (!stop) setLive(false);
      }
    };
    tick();
    const id = setInterval(tick, 2000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [rpc]);

  return (
    <span className="inline-flex items-center gap-1.5" title={live ? "live from the node" : "not live"}>
      <span aria-hidden className={`h-2 w-2 rounded-full ${live ? "bg-ok" : "bg-muted"}`} />
      <span className="text-muted">block</span>
      <span className="tabular-nums" aria-live="off">
        #{height.toLocaleString("en-US")}
      </span>
      <span className="sr-only">{live ? "(live)" : "(not live)"}</span>
    </span>
  );
}
