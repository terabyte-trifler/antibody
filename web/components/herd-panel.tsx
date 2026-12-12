// Herd-immunity panel (SRS 9A.5, FR-I-40..43): how much of the network is
// covered, how fast immunity arrives, and what it has stopped.
import Link from "next/link";
import type { HerdMetrics } from "../lib/herd";
import { shortPath } from "../lib/format";
import { Panel } from "./ui";

const blocks = (n: number | null) => (n === null ? "–" : `${n} block${n === 1 ? "" : "s"}`);

export function HerdPanel({ herd }: { herd: HerdMetrics }) {
  const pct = herd.enrolled ? Math.round((herd.subscribed / herd.enrolled) * 100) : 0;
  const tiles = [
    {
      label: "Coverage",
      value: `${herd.subscribed} / ${herd.enrolled}`,
      note: `${pct}% of enrolled realms subscribe to the registry · ${herd.guarded} with live invariants or meters${herd.subscriptionUnknown ? ` · ${herd.subscriptionUnknown} unreadable` : ""}`,
    },
    {
      label: "Time to immunity",
      value: blocks(herd.medianBlocks),
      note: herd.incidents.length
        ? `median from attack block to antibody block · p90 ${blocks(herd.p90Blocks)} · last ${herd.incidents.length} incident${herd.incidents.length === 1 ? "" : "s"}`
        : "no incidents yet",
    },
    {
      label: "Antibodies",
      value: `${herd.activeAntibodies} active`,
      note: `${herd.totalAntibodies} published in total · ${herd.variantsCaught} renamed exploit cop${herd.variantsCaught === 1 ? "y" : "ies"} caught by source hash`,
    },
    {
      label: "Calls rejected",
      value: String(herd.blockedCalls),
      note: "BLOCKED or PAUSED rejections counted by the watcher",
    },
  ];
  return (
    <Panel title="Herd immunity">
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded border border-line bg-panel-2 px-3 py-2.5">
            <dt className="text-xs text-muted">{t.label}</dt>
            <dd className="mt-1 text-xl font-semibold tabular-nums">{t.value}</dd>
            <dd className="mt-1 text-[11px] leading-snug text-muted">{t.note}</dd>
          </div>
        ))}
      </dl>
      {herd.incidents.length > 0 && (
        <ol className="mt-3 space-y-1 font-mono text-xs text-muted">
          {herd.incidents.slice(0, 5).map((i) => (
            <li key={i.antibodyID}>
              antibody #{i.antibodyID} · {shortPath(i.victim)} · attack #{i.attackHeight} → immune #{i.immuneHeight}{" "}
              <span className="text-fg">({blocks(i.blocks)})</span>
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-[11px] text-muted">
        Subscription is read from each realm&apos;s on-chain source. <Link className="underline" href="/about">How this works</Link>
      </p>
    </Panel>
  );
}
