// Dashboard data source (FR-F-02, FR-F-03, FR-F-05). The mock preset serves
// validated mock data; gnodev and onyx read the registry's JSON getters and
// each realm's StatusJSON through GnoClient. Until the watcher's SSE stream
// exists (phase 4), the feed is rebuilt from on-chain trips and antibodies
// and flagged offline.
import { z } from "zod";
import { GnoClient } from "./gno";
import { getNetwork, paths, type Network } from "./network";
import { MOCK_HEIGHT, mockAntibodies, mockFeed, mockRealms, mockStats, mockStatus, mockTrips } from "./mock";
import { Antibody, FeedEvent, page, ProtectedRealm, ShieldStatus, Stats, Trip } from "./types";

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
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

function mockDashboard(network: Network): Dashboard {
  return {
    network, height: MOCK_HEIGHT, stats: mockStats, realms: mockRealms, status: mockStatus,
    antibodies: mockAntibodies, trips: mockTrips, feed: mockFeed, feedOffline: false, isMock: true,
  };
}

async function chainDashboard(network: Network): Promise<Dashboard> {
  const c = new GnoClient(network.rpc, { next: { revalidate: 5 } } as RequestInit);
  const reg = paths(network).registry;
  const [stats, realms, abs, trips] = await Promise.all([
    c.json(reg, "StatsJSON()", Stats),
    c.json(reg, "RealmsJSON()", z.array(ProtectedRealm)),
    c.json(reg, "ListAntibodiesJSON(0)", page(Antibody)),
    c.json(reg, "ListTripsJSON(0)", page(Trip)),
  ]);
  const status: Record<string, ShieldStatus> = {};
  await Promise.all(
    realms.data.map(async (r) => {
      try {
        status[r.path] = (await c.json(r.path, "StatusJSON()", ShieldStatus)).data;
      } catch {
        // Realm without StatusJSON (or not reachable): card shows registry data only.
      }
    }),
  );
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
    isMock: false,
  };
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
