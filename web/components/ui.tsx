import type { ReactNode } from "react";
import type { RealmStatus } from "@/lib/types";

export function Panel({ title, action, children, className = "" }: { title: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-panel ${className}`} aria-label={title}>
      <header className="flex items-center justify-between border-b border-line px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">{title}</h2>
        {action}
      </header>
      <div className="p-4">{children}</div>
    </section>
  );
}

/** Active/Paused never rely on colour alone: icon + text label (FR-F-42). */
export function StateBadge({ state }: { state: RealmStatus }) {
  const s = {
    active: { cls: "text-ok border-ok/40 bg-ok/10", icon: "●", label: "Active" },
    paused: { cls: "text-bad border-bad/50 bg-bad/10", icon: "■", label: "Paused" },
    retired: { cls: "text-muted border-line bg-panel-2", icon: "○", label: "Retired" },
  }[state];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-xs font-semibold ${s.cls}`}>
      <span aria-hidden>{s.icon}</span>
      {s.label}
    </span>
  );
}

export function Tag({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "warn" | "accent" }) {
  const cls = { muted: "text-muted border-line", warn: "text-warn border-warn/40", accent: "text-accent border-accent/40" }[tone];
  return <span className={`rounded border px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide ${cls}`}>{children}</span>;
}

export function MeterBar({ id, used, limit, windowBlocks }: { id: string; used: number; limit: number; windowBlocks: number }) {
  const pct = limit === 0 ? 0 : Math.min(100, Math.round((used / limit) * 100));
  const tone = pct >= 90 ? "bg-bad" : pct >= 70 ? "bg-warn" : "bg-accent";
  return (
    <div>
      <div className="mb-1 flex justify-between font-mono text-xs text-muted">
        <span>{id}</span>
        <span>
          {pct}% of {windowBlocks}-block limit
        </span>
      </div>
      <div className="h-1.5 rounded bg-panel-2" role="meter" aria-label={id} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}>
        <div className={`h-full rounded ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
