import Link from "next/link";
import type { ProtectedRealm, ShieldStatus } from "@/lib/types";
import { shortPath } from "@/lib/format";
import { MeterBar, StateBadge, Tag } from "./ui";

const resultIcon = { pass: "✓", fail: "✕", unchecked: "–" } as const;
const resultCls = { pass: "text-ok", fail: "text-bad", unchecked: "text-muted" } as const;

export function RealmCard({ realm, status }: { realm: ProtectedRealm; status?: ShieldStatus }) {
  const paused = realm.status === "paused";
  return (
    <article className={`rounded-lg border bg-panel p-4 ${paused ? "border-bad/60" : "border-line"}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">
            <Link className="hover:text-accent" href={`/realms/${realm.path}`}>
              {realm.name}
            </Link>
          </h3>
          <p className="truncate font-mono text-xs text-muted" title={realm.path}>
            {shortPath(realm.path)}
          </p>
        </div>
        <StateBadge state={realm.status} />
      </div>
      {realm.lab && (
        <div className="mt-2">
          <Tag tone="warn">Test only · lab</Tag>
        </div>
      )}
      {status && (
        <>
          <ul className="mt-3 space-y-1 font-mono text-xs">
            {status.invariants.map((inv) => (
              <li key={inv.id} className="flex items-center gap-2">
                <span className={resultCls[inv.lastResult]} aria-label={inv.lastResult}>
                  {resultIcon[inv.lastResult]}
                </span>
                <span className={inv.enabled ? "" : "text-muted line-through"}>{inv.id}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-2">
            {status.meters.map((m) => (
              <MeterBar key={m.id} {...m} />
            ))}
          </div>
          {paused && status.lastTripReason && (
            <p className="mt-3 rounded bg-bad/10 px-2 py-1 font-mono text-xs text-bad">{status.lastTripReason}</p>
          )}
        </>
      )}
    </article>
  );
}
