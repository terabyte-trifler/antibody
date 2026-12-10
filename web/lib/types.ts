// Shared types for Mission Control. They mirror SRS 11.4 (registry data
// model), FR-G-25 (Shield status) and 11.5 (watcher SSE events) exactly, and
// every chain or watcher payload is validated with these schemas before use
// (FR-F-06). Field names are camelCase, as the JSON getters emit them.
import { z } from "zod";

const bech32 = z.string().regex(/^g1[02-9ac-hj-np-z]{38}$/, "bech32 address");
const height = z.number().int().nonnegative();

/** Every JSON getter wraps its result as {"height": h, "data": ...} (FR-R-36). */
export const envelope = <T extends z.ZodTypeAny>(data: T) =>
  z.object({ height, data });

export const RealmStatus = z.enum(["active", "paused", "retired"]);
export type RealmStatus = z.infer<typeof RealmStatus>;

export const ProtectedRealm = z.object({
  path: z.string(),
  name: z.string(),
  owner: bech32,
  enrolledAt: height,
  status: RealmStatus,
  lab: z.boolean(),
  lastTripID: z.string(), // "" when never tripped
  blockedCalls: z.number().int().nonnegative(),
  reporters: z.array(z.string()), // FR-R-04 allowlist; [] = every registry reporter
});
export type ProtectedRealm = z.infer<typeof ProtectedRealm>;

export const AntibodyStatus = z.enum(["active", "retired", "expired"]); // expired is computed from expiresAt
export const Severity = z.union([z.literal(1), z.literal(2), z.literal(3)]);

export const Antibody = z.object({
  id: z.string(),
  callerAddr: bech32,
  callerPath: z.string(), // "" for direct user calls and MsgRun
  sourceHash: z.string(), // "" until the Medic computes it
  victim: z.string(),
  ruleID: z.string(),
  severity: Severity,
  status: AntibodyStatus,
  sandbox: z.boolean(),
  expiresAt: height, // 0 = no expiry; lab antibodies always set it (FR-R-18)
  reporter: bech32,
  txHash: z.string(),
  createdAt: height,
  autopsyID: z.string(), // "" until attached
  retireReason: z.string(), // "" unless retired
  parentID: z.string(), // FR-R-16: set on a source-hash variant
});
export type Antibody = z.infer<typeof Antibody>;

export const Trip = z.object({
  id: z.string(),
  victim: z.string(),
  ruleID: z.string(),
  txHash: z.string(),
  height,
  reporter: bech32,
});
export type Trip = z.infer<typeof Trip>;

export const Addendum = z.object({ height, markdown: z.string() });

export const Autopsy = z.object({
  id: z.string(),
  antibodyID: z.string(),
  markdown: z.string(),
  model: z.string(),
  promptVersion: z.string(),
  createdAt: height,
  addenda: z.array(Addendum),
});
export type Autopsy = z.infer<typeof Autopsy>;

export const Reporter = z.object({
  addr: bech32,
  addedAt: height,
  published: z.number().int().nonnegative(),
  retired: z.number().int().nonnegative(),
});
export type Reporter = z.infer<typeof Reporter>;

/** StatsJSON() payload, the FR-R-30 / FR-F-10 counters. */
export const Stats = z.object({
  protectedRealms: z.number().int().nonnegative(),
  activeAntibodies: z.number().int().nonnegative(),
  trips24h: z.number().int().nonnegative(),
  blockedCalls: z.number().int().nonnegative(),
});
export type Stats = z.infer<typeof Stats>;

/** A page of records from the List*JSON getters (at most 50, FR-R-35). */
export const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ page: z.number().int().nonnegative(), total: z.number().int().nonnegative(), items: z.array(item).max(50) });

/** Shield.StatusJSON() data (FR-G-25, FR-G-26), inside the usual {height, data} envelope. */
export const InvariantStatus = z.object({
  id: z.string(),
  enabled: z.boolean(),
  lastResult: z.enum(["pass", "fail", "unchecked"]),
});
export const MeterStatus = z.object({
  id: z.string(),
  enabled: z.boolean(),
  windowBlocks: z.number().int().positive(),
  limit: z.number().int().nonnegative(),
  used: z.number().int().nonnegative(),
});
export const ShieldStatus = z.object({
  name: z.string(),
  state: RealmStatus,
  owner: bech32,
  guardian: z.union([bech32, z.literal("")]),
  invariants: z.array(InvariantStatus),
  meters: z.array(MeterStatus),
  tripCount: z.number().int().nonnegative(),
  lastTripReason: z.string(),
  lastTripHeight: height, // 0 = never tripped
});
export type ShieldStatus = z.infer<typeof ShieldStatus>;

/** Watcher SSE record (11.5, FR-W-35). */
export const EventType = z.enum([
  "signal",
  "trip",
  "logtrip",
  "publish",
  "autopsy-queued",
  "autopsy-attached",
  "lab-reset",
]);
export type EventType = z.infer<typeof EventType>;

export const FeedEvent = z.object({
  type: EventType,
  realm: z.string(),
  ruleID: z.string(),
  caller: z.string(),
  txHash: z.string(),
  height,
  antibodyID: z.string().optional(),
  autopsyID: z.string().optional(),
  ts: z.string(), // RFC 3339, watcher wall clock
});
export type FeedEvent = z.infer<typeof FeedEvent>;

/** Rejection codes in `ANTIBODY:<CODE>:<ruleID>:<detail>` (FR-G-11). */
export const RejectCode = z.enum(["PAUSED", "BLOCKED", "INVARIANT", "RATE"]);
export type Rejection = { code: z.infer<typeof RejectCode>; ruleID: string; detail: string };

export function parseRejection(msg: string): Rejection | null {
  const m = msg.match(/ANTIBODY:(PAUSED|BLOCKED|INVARIANT|RATE):([^:\s]*):([^\n"]*)/);
  if (!m) return null;
  return { code: m[1] as Rejection["code"], ruleID: m[2], detail: m[3] };
}
