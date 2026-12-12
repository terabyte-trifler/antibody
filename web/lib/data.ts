// Dashboard data source (FR-F-02, FR-F-03, FR-F-05). The mock preset serves
// validated mock data; gnodev and onyx read the registry's JSON getters and
// each realm's StatusJSON through GnoClient. Until the watcher's SSE stream
// exists (phase 4), the feed is rebuilt from on-chain trips and antibodies
// and flagged offline.
import { z } from "zod";
import { GnoClient } from "./gno";
import { getNetwork, paths, type Network } from "./network";
import { MOCK_HEIGHT, mockAntibodies, mockAutopsies, mockFeed, mockRealms, mockStats, mockStatus, mockTrips } from "./mock";
import { isAddress, latestAutopsy, resetIn, visitorBlocks, type LabRealm, type LabState } from "./lab";
import { herdMetrics, subscribesTo, type HerdMetrics } from "./herd";
import { Antibody, Autopsy, FeedEvent, page, ProtectedRealm, ShieldStatus, Stats, Trip } from "./types";

export interface Dashboard {
  network: Network;
  height: number;
  stats: Stats;
  realms: ProtectedRealm[];
  status: Record<string, ShieldStatus>;
  antibodies: Antibody[];
  trips: Trip[];
  feed: FeedEvent[];
  feedOffline: boolean;
  herd: HerdMetrics;
  isMock: boolean;
  error?: string;
}

export async function getDashboard(): Promise<Dashboard> {
  const network = getNetwork();
  if (network.name === "mock" || !network.rpc) return mockDashboard(network);
  try {
    return await chainDashboard(network);
  } catch (e) {
    // Keep the page up and say why (NFR-08); never show stale mock data as live.
    return {
      network, height: 0, stats: { protectedRealms: 0, activeAntibodies: 0, trips24h: 0, blockedCalls: 0 },
      realms: [], status: {}, antibodies: [], trips: [], feed: [], feedOffline: true, isMock: false,
      herd: herdMetrics({ realms: [], status: {}, subscribed: {}, antibodies: [], totalAntibodies: 0, trips: [], blockedCalls: 0 }),
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

function mockDashboard(network: Network): Dashboard {
  return {
    network, height: MOCK_HEIGHT, stats: mockStats, realms: mockRealms, status: mockStatus,
    antibodies: mockAntibodies, trips: mockTrips, feed: mockFeed, feedOffline: false, isMock: true,
    herd: herdMetrics({
      realms: mockRealms, status: mockStatus, subscribed: Object.fromEntries(mockRealms.map((r) => [r.path, true])),
      antibodies: mockAntibodies, totalAntibodies: mockAntibodies.length, trips: mockTrips, blockedCalls: mockStats.blockedCalls,
    }),
  };
}

async function chainDashboard(network: Network): Promise<Dashboard> {
  const c = new GnoClient(network.rpc, { cache: "no-store" });
  const reg = paths(network).registry;
  const [stats, realms, abs, trips] = await Promise.all([
    c.json(reg, "StatsJSON()", Stats),
    c.json(reg, "RealmsJSON()", z.array(ProtectedRealm)),
    c.json(reg, "ListAntibodiesJSON(0)", page(Antibody)),
    c.json(reg, "ListTripsJSON(0)", page(Trip)),
  ]);
  const status: Record<string, ShieldStatus> = {};
  const [, subscribed] = await Promise.all([
    Promise.all(
      realms.data.map(async (r) => {
        try {
          status[r.path] = (await c.json(r.path, "StatusJSON()", ShieldStatus)).data;
        } catch {
          // Realm without StatusJSON (or not reachable): card shows registry data only.
        }
      }),
    ),
    subscriptions(c, realms.data.map((r) => r.path), reg),
  ]);
  return {
    network,
    height: stats.height,
    stats: stats.data,
    realms: realms.data,
    status,
    antibodies: abs.data.items,
    trips: trips.data.items,
    feed: feedFromChain(trips.data.items, abs.data.items),
    feedOffline: true,
    herd: herdMetrics({
      realms: realms.data, status, subscribed, antibodies: abs.data.items, totalAntibodies: abs.data.total,
      trips: trips.data.items, blockedCalls: stats.data.blockedCalls,
    }),
    isMock: false,
  };
}

/** subscriptions reads each enrolled realm's on-chain source and reports
 *  whether it subscribes to the registry (FR-I-40). Unreadable realms stay
 *  undefined, never "not subscribed". At most 50 realms per request. */
async function subscriptions(c: GnoClient, realmPaths: string[], registry: string): Promise<Record<string, boolean | undefined>> {
  const out: Record<string, boolean | undefined> = {};
  await Promise.all(
    realmPaths.slice(0, 50).map(async (path) => {
      try {
        const files = (await c.file(path)).split("\n").filter((f) => /^[\w.-]+\.gno$/.test(f) && !/_(test|filetest)\.gno$/.test(f));
        const srcs = await Promise.all(files.map((f) => c.file(`${path}/${f}`)));
        out[path] = subscribesTo(srcs.join("\n"), registry);
      } catch {
        out[path] = undefined;
      }
    }),
  );
  return out;
}

const ADDR = /g1[02-9ac-hj-np-z]{38}/;

/** registryAdmin returns the registry admin address, or "" when unknown. */
async function registryAdmin(c: GnoClient, registry: string): Promise<string> {
  try {
    return ADDR.exec(await c.qeval(registry, "Admin()"))?.[0] ?? "";
  } catch {
    return "";
  }
}

/** Polling fallback for the live feed (FR-F-05): trips and antibodies as events, newest first. */
export function feedFromChain(trips: Trip[], antibodies: Antibody[]): FeedEvent[] {
  const ev: FeedEvent[] = [];
  for (const t of trips) {
    ev.push({ type: "trip", realm: t.victim, ruleID: t.ruleID, caller: t.reporter, txHash: t.txHash, height: t.height, ts: "" });
  }
  for (const a of antibodies) {
    ev.push({ type: "publish", realm: a.victim, ruleID: a.ruleID, caller: a.callerAddr, txHash: a.txHash, height: a.createdAt, antibodyID: a.id, ts: "" });
    if (a.autopsyID) {
      ev.push({ type: "autopsy-attached", realm: a.victim, ruleID: a.ruleID, caller: a.callerAddr, txHash: a.txHash, height: a.createdAt, antibodyID: a.id, autopsyID: a.autopsyID, ts: "" });
    }
  }
  return ev.sort((x, y) => y.height - x.height).slice(0, 20);
}

// ---- per-page loaders (FR-F-11, FR-F-12) --------------------------------------

function client(network: Network) {
  return new GnoClient(network.rpc, { cache: "no-store" });
}
const isMock = (n: Network) => n.name === "mock" || !n.rpc;

export interface AntibodyPage {
  network: Network;
  height: number;
  page: number;
  total: number;
  pageSize: number;
  items: Antibody[];
}

export const PAGE_SIZE = 50; // registry PageSize

export async function getAntibodies(pageNo: number): Promise<AntibodyPage> {
  const network = getNetwork();
  if (isMock(network)) {
    return { network, height: MOCK_HEIGHT, page: 0, total: mockAntibodies.length, pageSize: PAGE_SIZE, items: mockAntibodies };
  }
  const r = await client(network).json(paths(network).registry, `ListAntibodiesJSON(${pageNo})`, page(Antibody));
  return { network, height: r.height, page: r.data.page, total: r.data.total, pageSize: PAGE_SIZE, items: r.data.items };
}

export interface RealmDetail {
  network: Network;
  height: number;
  realm: ProtectedRealm | null;
  status?: ShieldStatus;
  trips: Trip[];
  antibodies: Antibody[];
  admin: string; // registry admin, "" when unknown (may retire antibodies, FR-R-15)
}

/** One realm: registry record, live Shield status, its trips and antibodies (newest page). */
export async function getRealmDetail(path: string): Promise<RealmDetail> {
  const network = getNetwork();
  if (isMock(network)) {
    return {
      network, height: MOCK_HEIGHT, realm: mockRealms.find((r) => r.path === path) ?? null, status: mockStatus[path],
      trips: mockTrips.filter((t) => t.victim === path), antibodies: mockAntibodies.filter((a) => a.victim === path), admin: "",
    };
  }
  const c = client(network);
  const reg = paths(network).registry;
  const [realms, trips, abs, admin] = await Promise.all([
    c.json(reg, "RealmsJSON()", z.array(ProtectedRealm)),
    c.json(reg, "ListTripsJSON(0)", page(Trip)),
    c.json(reg, "ListAntibodiesJSON(0)", page(Antibody)),
    registryAdmin(c, reg),
  ]);
  const realm = realms.data.find((r) => r.path === path) ?? null;
  let status: ShieldStatus | undefined;
  if (realm) {
    try {
      status = (await c.json(path, "StatusJSON()", ShieldStatus)).data;
    } catch {
      status = undefined;
    }
  }
  return {
    network, height: realms.height, realm, status, admin,
    trips: trips.data.items.filter((t) => t.victim === path),
    antibodies: abs.data.items.filter((a) => a.victim === path),
  };
}

export interface AutopsyDetail {
  network: Network;
  autopsy: Autopsy | null;
  antibody: Antibody | null;
  retirers: string[]; // victim owner and registry admin (FR-R-15)
}

export async function getAutopsy(id: string): Promise<AutopsyDetail> {
  const network = getNetwork();
  if (isMock(network)) {
    const autopsy = mockAutopsies.find((a) => a.id === id) ?? null;
    return { network, autopsy, antibody: mockAntibodies.find((a) => a.id === autopsy?.antibodyID) ?? null, retirers: [] };
  }
  if (!/^[0-9]{1,10}$/.test(id)) return { network, autopsy: null, antibody: null, retirers: [] };
  const c = client(network);
  const reg = paths(network).registry;
  const au = await c.json(reg, `GetAutopsyJSON("${id}")`, Autopsy.nullable());
  if (!au.data) return { network, autopsy: null, antibody: null, retirers: [] };
  const [ab, realms, admin] = await Promise.all([
    c.json(reg, `GetAntibodyJSON("${au.data.antibodyID}")`, Antibody.nullable()),
    c.json(reg, "RealmsJSON()", z.array(ProtectedRealm)),
    registryAdmin(c, reg),
  ]);
  const owner = realms.data.find((r) => r.path === ab.data?.victim)?.owner ?? "";
  return { network, autopsy: au.data, antibody: ab.data, retirers: [owner, admin].filter(Boolean) };
}

/** Attack Lab state for an optional visitor address (FR-F-20..25). */
export async function getLabState(addr = ""): Promise<LabState> {
  const network = getNetwork();
  const p = paths(network);
  const labPaths = [p.labVault, p.labLend];
  const visitor = isAddress(addr) ? addr : "";
  if (isMock(network)) {
    const lr = (path: string): LabRealm => {
      const status = mockStatus[path] ?? null;
      return { path, realm: mockRealms.find((r) => r.path === path) ?? null, status, resetIn: resetIn(status, MOCK_HEIGHT, network.lab.resetBlocks) };
    };
    return {
      height: MOCK_HEIGHT, exploit: p.exploit, exploitDeployed: true, vault: lr(p.labVault), lend: lr(p.labLend),
      visitor: visitor ? visitorBlocks(mockAntibodies, visitor, labPaths, MOCK_HEIGHT) : [],
      latestAutopsyID: latestAutopsy(mockAntibodies, labPaths),
    };
  }
  const empty = (path: string): LabRealm => ({ path, realm: null, status: null, resetIn: 0 });
  const c = client(network);
  try {
    const [realms, abs, exploitDeployed] = await Promise.all([
      c.json(p.registry, "RealmsJSON()", z.array(ProtectedRealm)),
      c.json(p.registry, "ListAntibodiesJSON(0)", page(Antibody)),
      c.file(p.exploit).then(() => true, () => false),
    ]);
    const h = realms.height;
    const lr = async (path: string): Promise<LabRealm> => {
      const realm = realms.data.find((r) => r.path === path) ?? null;
      let status: ShieldStatus | null = null;
      if (realm) {
        try {
          status = (await c.json(path, "StatusJSON()", ShieldStatus)).data;
        } catch {
          status = null;
        }
      }
      return { path, realm, status, resetIn: resetIn(status, h, network.lab.resetBlocks) };
    };
    const [vault, lend] = await Promise.all([lr(p.labVault), lr(p.labLend)]);
    return {
      height: h, exploit: p.exploit, exploitDeployed, vault, lend,
      visitor: visitor ? visitorBlocks(abs.data.items, visitor, labPaths, h) : [],
      latestAutopsyID: latestAutopsy(abs.data.items, labPaths),
    };
  } catch (e) {
    return {
      height: 0, exploit: p.exploit, exploitDeployed: false, vault: empty(p.labVault), lend: empty(p.labLend),
      visitor: [], latestAutopsyID: "", error: e instanceof Error ? e.message : String(e),
    };
  }
}
