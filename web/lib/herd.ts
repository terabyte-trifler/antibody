// Herd-immunity metrics (SRS 9A.5, FR-I-40..43), computed from registry data
// Mission Control already reads. Pure functions so they are unit-tested.
import type { Antibody, ProtectedRealm, ShieldStatus, Trip } from "./types";

export interface Incident {
  antibodyID: string;
  victim: string;
  attackHeight: number; // height of the failed attack tx (from LogTrip)
  immuneHeight: number; // height the antibody was published
  blocks: number;
}

export interface HerdMetrics {
  enrolled: number;
  guarded: number; // realms whose Shield reports at least one invariant or meter
  subscribed: number; // realms whose source subscribes to the registry
  subscriptionUnknown: number; // realms whose source could not be read
  incidents: Incident[]; // newest first, at most 30 (FR-I-41)
  medianBlocks: number | null;
  p90Blocks: number | null;
  activeAntibodies: number;
  totalAntibodies: number;
  variantsCaught: number; // antibodies raised by source-hash match (FR-R-16)
  blockedCalls: number;
}

/** subscribesTo reports whether realm source imports the registry and
 *  passes its IsBlocked to Shield.Subscribe. */
export function subscribesTo(source: string, registryPath: string): boolean {
  if (!source.includes(`"${registryPath}"`)) return false;
  return /\.Subscribe\(\s*"[^"]*"\s*,\s*[A-Za-z_][A-Za-z0-9_]*\.IsBlocked\b/.test(source);
}

/** nearest-rank percentile over a sorted copy; null for no data. */
export function percentile(xs: number[], p: number): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

/** incidents pairs each antibody with the trip logged for the same attack
 *  tx on the same victim. Source-hash variants have no attack of their own
 *  and are skipped. */
export function incidents(antibodies: Antibody[], trips: Trip[], limit = 30): Incident[] {
  const byTx = new Map<string, Trip>();
  for (const t of trips) byTx.set(`${t.victim}|${t.txHash}`, t);
  const out: Incident[] = [];
  for (const a of [...antibodies].sort((x, y) => y.createdAt - x.createdAt)) {
    if (a.parentID) continue;
    const t = byTx.get(`${a.victim}|${a.txHash}`);
    if (!t || a.createdAt < t.height) continue;
    out.push({ antibodyID: a.id, victim: a.victim, attackHeight: t.height, immuneHeight: a.createdAt, blocks: a.createdAt - t.height });
    if (out.length === limit) break;
  }
  return out;
}

export function herdMetrics(input: {
  realms: ProtectedRealm[];
  status: Record<string, ShieldStatus | undefined>;
  subscribed: Record<string, boolean | undefined>;
  antibodies: Antibody[];
  totalAntibodies: number;
  trips: Trip[];
  blockedCalls: number;
}): HerdMetrics {
  const { realms, status, subscribed, antibodies, trips } = input;
  const inc = incidents(antibodies, trips);
  const blocks = inc.map((i) => i.blocks);
  return {
    enrolled: realms.length,
    guarded: realms.filter((r) => {
      const s = status[r.path];
      return !!s && s.invariants.length + s.meters.length > 0;
    }).length,
    subscribed: realms.filter((r) => subscribed[r.path] === true).length,
    subscriptionUnknown: realms.filter((r) => subscribed[r.path] === undefined).length,
    incidents: inc,
    medianBlocks: percentile(blocks, 50),
    p90Blocks: percentile(blocks, 90),
    activeAntibodies: antibodies.filter((a) => a.status === "active").length,
    totalAntibodies: input.totalAntibodies,
    variantsCaught: antibodies.filter((a) => a.parentID !== "").length,
    blockedCalls: input.blockedCalls,
  };
}
