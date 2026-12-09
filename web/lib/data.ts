// Dashboard data source. Phase 0 serves validated mock data; from phase 2
// the gnodev/onyx presets read the registry JSON getters through GnoClient.
import { getNetwork } from "./network";
import { MOCK_HEIGHT, mockAntibodies, mockFeed, mockRealms, mockStats, mockStatus, mockTrips } from "./mock";

export async function getDashboard() {
  const network = getNetwork();
  // TODO(phase 2): if network.name !== "mock", read StatsJSON/RealmsJSON/
  // ListAntibodiesJSON/ListTripsJSON from the registry and each realm's StatusJSON.
  return {
    network,
    height: MOCK_HEIGHT,
    stats: mockStats,
    realms: mockRealms,
    status: mockStatus,
    antibodies: mockAntibodies,
    trips: mockTrips,
    feed: mockFeed,
    feedOffline: false,
    isMock: true,
  };
}
