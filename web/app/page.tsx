import { BlockTicker } from "@/components/block-ticker";
import { LiveFeed } from "@/components/live-feed";
import { RealmCard } from "@/components/realm-card";
import { Panel, Tag } from "@/components/ui";
import { getDashboard } from "@/lib/data";
import { shortAddr, shortPath } from "@/lib/format";
import { paths } from "@/lib/network";

export const revalidate = 5; // FR-F-03

export default async function MissionControl() {
  const d = await getDashboard();
  const registry = paths(d.network).registry;
  const dashboardUrl = d.network.gnoweb ? `${d.network.gnoweb}/${registry.replace(/^gno\.land\//, "")}` : undefined;

  const counters = [
    { label: "Protected realms", value: d.stats.protectedRealms },
    { label: "Active antibodies", value: d.stats.activeAntibodies },
    { label: "Trips (24 h)", value: d.stats.trips24h },
    { label: "Blocked calls", value: d.stats.blockedCalls },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mission control</h1>
          <p className="text-sm text-muted">Attacks blocked, realms immunized and autopsies published, live from the chain.</p>
        </div>
        <div className="flex items-center gap-2 font-mono text-sm">
          {d.isMock && <Tag tone="warn">Mock data</Tag>}
          <Tag tone="accent">{d.network.chainId}</Tag>
          <BlockTicker rpc={d.network.rpc} initial={d.height} />
        </div>
      </div>

      {d.error && (
        <p role="alert" className="rounded border border-bad/50 bg-bad/10 px-3 py-2 text-sm text-bad">
          Could not read the registry on {d.network.chainId}: {d.error}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {counters.map((c) => (
          <div key={c.label} className="rounded-lg border border-line bg-panel px-4 py-3">
            <dt className="text-xs text-muted">{c.label}</dt>
            <dd className="mt-1 text-2xl font-semibold tabular-nums">{c.value}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel title="Protected realms">
            <div className="grid gap-3 sm:grid-cols-2">
              {d.realms.map((r) => (
                <RealmCard key={r.path} realm={r} status={d.status[r.path]} />
              ))}
            </div>
          </Panel>

          <Panel title="Latest antibodies">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-muted">
                  <tr>
                    <th className="pb-2 pr-4 font-medium">#</th>
                    <th className="pb-2 pr-4 font-medium">Caller</th>
                    <th className="pb-2 pr-4 font-medium">Victim</th>
                    <th className="pb-2 pr-4 font-medium">Rule</th>
                    <th className="pb-2 pr-4 font-medium">Severity</th>
                    <th className="pb-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-xs">
                  {d.antibodies.map((a) => (
                    <tr key={a.id} className="border-t border-line">
                      <td className="py-2 pr-4">{a.id}</td>
                      <td className="py-2 pr-4">
                        {shortAddr(a.callerAddr)}
                        {a.callerPath && <div className="text-muted">{shortPath(a.callerPath)}</div>}
                      </td>
                      <td className="py-2 pr-4">{shortPath(a.victim)}</td>
                      <td className="py-2 pr-4">{a.ruleID}</td>
                      <td className="py-2 pr-4">{a.severity}</td>
                      <td className="space-x-1 py-2">
                        <span className={a.status === "active" ? "text-accent" : "text-muted"}>{a.status}</span>
                        {a.sandbox && <Tag tone="warn">sandbox · exp #{a.expiresAt}</Tag>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <Panel title="Live feed" action={<span className="text-xs text-muted">watcher</span>}>
          <LiveFeed events={d.feed} txUrl={d.network.explorerTx} offline={d.feedOffline} />
        </Panel>
      </div>

      <p className="text-xs text-muted">
        Every number here also lives on-chain in the registry&apos;s <code className="font-mono">Render()</code> dashboard
        {dashboardUrl ? (
          <>
            {" "}
            at{" "}
            <a className="text-accent underline" href={dashboardUrl}>
              {shortPath(registry)}
            </a>
          </>
        ) : null}
        .
      </p>
    </div>
  );
}
