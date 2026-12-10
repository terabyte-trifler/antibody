import type { FeedEvent } from "@/lib/types";
import { shortAddr, shortHash, shortPath } from "@/lib/format";

const label: Record<FeedEvent["type"], { text: string; cls: string }> = {
  signal: { text: "Attack signal", cls: "text-bad" },
  trip: { text: "Breaker tripped", cls: "text-bad" },
  logtrip: { text: "Trip logged", cls: "text-muted" },
  publish: { text: "Antibody published", cls: "text-accent" },
  "autopsy-queued": { text: "Autopsy queued", cls: "text-muted" },
  "autopsy-attached": { text: "Autopsy on-chain", cls: "text-accent" },
  "lab-reset": { text: "Lab reset", cls: "text-ok" },
};

export function LiveFeed({ events, txUrl, offline, live }: { events: FeedEvent[]; txUrl: (h: string) => string; offline?: boolean; live?: boolean }) {
  return (
    <div>
      {live && (
        <p className="mb-3 flex items-center gap-2 text-xs text-ok" role="status">
          <span className="inline-block h-2 w-2 rounded-full bg-ok" aria-hidden /> Live from the watcher
        </p>
      )}
      {offline && (
        <p className="mb-3 rounded border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn" role="status">
          Live feed offline: showing chain data by polling.
        </p>
      )}
      {events.length === 0 && <p className="text-sm text-muted">No events yet.</p>}
      <ol className="space-y-2" aria-live="polite">
        {events.map((e, i) => (
          <li key={`${e.type}-${e.height}-${i}`} className="rounded border border-line bg-panel-2 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className={`text-sm font-semibold ${label[e.type].cls}`}>{label[e.type].text}</span>
              <span className="font-mono text-xs text-muted">#{e.height.toLocaleString("en-US")}</span>
            </div>
            <div className="mt-0.5 flex flex-wrap gap-x-3 font-mono text-xs text-muted">
              <span>{shortPath(e.realm)}</span>
              <span>{e.ruleID}</span>
              <span>by {shortAddr(e.caller)}</span>
              {e.antibodyID && <span>antibody #{e.antibodyID}</span>}
              {e.txHash && (
                <a className="text-accent underline-offset-2 hover:underline" href={txUrl(e.txHash)}>
                  tx {shortHash(e.txHash)}
                </a>
              )}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
