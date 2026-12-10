// Network presets (FR-F-02). Everything here is public: endpoints and paths
// only, never keys (C-10, FR-F-41). NEXT_PUBLIC_NETWORK picks the preset;
// any NEXT_PUBLIC_* value overrides a single field.

export type NetworkName = "gnodev" | "onyx" | "mock";

export interface Network {
  name: NetworkName;
  chainId: string;
  rpc: string;
  indexer: string;
  gnoweb: string;
  explorerTx: (hash: string) => string;
  watcherUrl: string;
  ns: string;
  nsB: string;
  chainName: string; // shown when Adena adds the network
  guardian: string; // the watcher's reporter/guardian address, pre-filled in /adopt
  faucet: string; // "" when there is none (gnodev)
  lab: LabConfig;
}

/** Attack Lab settings (FR-F-20..25). The exploit realm exposes
 *  `func <exploitFn>(cur realm, target string)` and refuses any target but
 *  the lab and demo realms on its own allowlist (FR-D-13). */
export interface LabConfig {
  exploitFn: string;
  resetBlocks: number; // watcher lab.reset_blocks (FR-W-36)
  minUgnot: number; // balance below which the Lab points to the faucet
}

const lab: LabConfig = { exploitFn: "Attack", resetBlocks: 20, minUgnot: 2_000_000 };

const presets: Record<NetworkName, Network> = {
  mock: {
    name: "mock",
    chainId: "dev",
    rpc: "",
    indexer: "",
    gnoweb: "http://127.0.0.1:8888",
    explorerTx: (h) => `#tx-${encodeURIComponent(h)}`,
    watcherUrl: "",
    ns: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5",
    nsB: "g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f",
    chainName: "Mock",
    guardian: "g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg",
    faucet: "",
    lab,
  },
  gnodev: {
    name: "gnodev",
    chainId: "dev",
    rpc: "http://127.0.0.1:26657",
    indexer: "",
    gnoweb: "http://127.0.0.1:8888",
    explorerTx: (h) => `http://127.0.0.1:26657/tx?hash=${encodeURIComponent(h)}`,
    watcherUrl: "http://127.0.0.1:8787",
    ns: "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5",
    nsB: "g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f",
    chainName: "gnodev (local)",
    guardian: "g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg",
    faucet: "",
    lab,
  },
  onyx: {
    name: "onyx",
    chainId: "onyx-1",
    rpc: "https://rpc.onyx.testnets.gno.land:443",
    indexer: "https://indexer.onyx.testnets.gno.land/graphql/query",
    gnoweb: "https://onyx.testnets.gno.land",
    explorerTx: (h) => `https://gnoscan.io/transactions/details?txhash=${encodeURIComponent(h)}&chainId=onyx-1`,
    watcherUrl: "",
    ns: "g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e",
    nsB: "g1ck0kg3qr5ljfzy6nn4g50xye8umeqgqteeexcv",
    chainName: "Gno.land Onyx testnet",
    guardian: "g15mhgzjaaru5tl8eqquvyn2984nmrjekzaxxw9r",
    faucet: "https://faucet.gno.land",
    lab,
  },
};

export function getNetwork(): Network {
  const name = (process.env.NEXT_PUBLIC_NETWORK ?? "mock") as NetworkName;
  const base = presets[name] ?? presets.mock;
  return {
    ...base,
    rpc: process.env.NEXT_PUBLIC_RPC ?? base.rpc,
    gnoweb: process.env.NEXT_PUBLIC_GNOWEB ?? base.gnoweb,
    watcherUrl: process.env.NEXT_PUBLIC_WATCHER_URL ?? base.watcherUrl,
    ns: process.env.NEXT_PUBLIC_NS ?? base.ns,
    nsB: process.env.NEXT_PUBLIC_NS_B ?? base.nsB,
    guardian: process.env.NEXT_PUBLIC_GUARDIAN ?? base.guardian,
    lab: {
      ...base.lab,
      exploitFn: process.env.NEXT_PUBLIC_LAB_EXPLOIT_FN ?? base.lab.exploitFn,
      resetBlocks: Number(process.env.NEXT_PUBLIC_LAB_RESET_BLOCKS ?? base.lab.resetBlocks),
    },
  };
}

/** Realm and package paths for a network (SRS 9.2, App. B). */
export function paths(n: Network) {
  return {
    antibody: `gno.land/p/${n.ns}/antibody`,
    registry: `gno.land/r/${n.ns}/registry`,
    vaultA: `gno.land/r/${n.ns}/vaulta`,
    vaultAUnguarded: `gno.land/r/${n.ns}/vaultaunguarded`,
    vaultB: `gno.land/r/${n.nsB}/lendb`,
    exploit: `gno.land/r/${n.ns}/exploit`,
    labVault: `gno.land/r/${n.ns}/labvault`,
    labLend: `gno.land/r/${n.nsB}/lablend`,
  };
}
