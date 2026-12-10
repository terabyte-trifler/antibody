// Attack Lab state (FR-F-20..25). Pure functions over chain data, shared by
// the server page, the /api/lab route and the client runner.
import type { Antibody, ProtectedRealm, ShieldStatus } from "./types";

export interface LabRealm {
  path: string;
  realm: ProtectedRealm | null; // null: not enrolled (or not deployed)
  status: ShieldStatus | null; // null: StatusJSON unreachable
  resetIn: number; // blocks until the watcher unpauses it (FR-W-36); 0 when active
}

export interface LabState {
  height: number;
  exploit: string;
  exploitDeployed: boolean;
  vault: LabRealm;
  lend: LabRealm;
  /** The visitor's active sandbox antibodies on lab realms (FR-F-24). */
  visitor: Antibody[];
  /** Newest autopsy on a lab realm, readable while the lab is paused (FR-F-23). */
  latestAutopsyID: string;
  error?: string;
}

/** resetIn: blocks left before the lab reset for a paused lab realm. */
export function resetIn(status: ShieldStatus | null, height: number, resetBlocks: number): number {
  if (!status || status.state !== "paused" || status.lastTripHeight === 0) return 0;
  return Math.max(0, status.lastTripHeight + resetBlocks - height);
}

/** problems lists why the Lab cannot run yet; empty when it can (FR-F-25:
 *  it only ever targets the two lab realms). */
export function problems(s: LabState): string[] {
  const out: string[] = [];
  if (s.error) out.push(`Chain unreachable: ${s.error}`);
  if (!s.exploitDeployed) out.push(`Exploit realm ${s.exploit} is not deployed on this network.`);
  for (const [label, r] of [["Lab Vault", s.vault], ["Lab Lend", s.lend]] as const) {
    if (!r.realm) out.push(`${label} (${r.path}) is not enrolled in the registry.`);
    else if (!r.realm.lab) out.push(`${label} is enrolled but not flagged as a lab realm (SetLab).`);
  }
  return out;
}

/** visitorBlocks returns the visitor's active, unexpired sandbox antibodies
 *  on the given lab realms. */
export function visitorBlocks(all: Antibody[], addr: string, labPaths: string[], height: number): Antibody[] {
  return all.filter(
    (a) =>
      a.callerAddr === addr &&
      a.status === "active" &&
      labPaths.includes(a.victim) &&
      (a.expiresAt === 0 || a.expiresAt > height),
  );
}

/** latestAutopsy returns the newest autopsy ID among lab-realm antibodies. */
export function latestAutopsy(all: Antibody[], labPaths: string[]): string {
  const withAutopsy = all
    .filter((a) => labPaths.includes(a.victim) && a.autopsyID !== "")
    .sort((a, b) => b.createdAt - a.createdAt);
  return withAutopsy[0]?.autopsyID ?? "";
}

export const isAddress = (s: string) => /^g1[02-9ac-hj-np-z]{38}$/.test(s);
