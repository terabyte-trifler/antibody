import Link from "next/link";
import { AntibodyTable } from "@/components/antibody-table";
import { OwnerPanel } from "@/components/owner-panel";
import { RealmCard } from "@/components/realm-card";
import { Panel, Tag } from "@/components/ui";
import { getRealmDetail } from "@/lib/data";
import { shortHash, shortPath } from "@/lib/format";

export const dynamic = "force-dynamic";

const decode = (segs: string[]) => segs.map(decodeURIComponent).join("/");

export async function generateMetadata({ params }: { params: Promise<{ path: string[] }> }) {
  return { title: `Antibody · ${shortPath(decode((await params).path))}` };
}

export default async function Page({ params }: { params: Promise<{ path: string[] }> }) {
  const path = decode((await params).path);
  const d = await getRealmDetail(path);
  const gnoweb = d.network.gnoweb ? `${d.network.gnoweb}/${path.replace(/^gno\.land\//, "")}` : undefined;

  if (!d.realm) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Not a protected realm</h1>
        <p className="font-mono text-sm text-muted">{path}</p>
        <Link className="text-accent underline" href="/">Back to mission control</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight">{d.realm.name}</h1>
          <p className="truncate font-mono text-xs text-muted">{path}</p>
        </div>
        <div className="flex items-center gap-2 font-mono text-sm">
          <Tag tone="accent">{d.network.chainId}</Tag>
          <span className="text-muted">#{d.height}</span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
        <div className="space-y-3">
          <RealmCard realm={d.realm} status={d.status} />
          <dl className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-panel p-4 text-xs">
            <dt className="text-muted">Owner</dt>
            <dd className="truncate font-mono" title={d.realm.owner}>{d.realm.owner}</dd>
            <dt className="text-muted">Enrolled at</dt>
            <dd className="font-mono">#{d.realm.enrolledAt}</dd>
            <dt className="text-muted">Blocked calls</dt>
            <dd className="font-mono">{d.realm.blockedCalls}</dd>
            <dt className="text-muted">Trusted reporters</dt>
            <dd className="font-mono">{d.realm.reporters.length ? d.realm.reporters.length : "all registry reporters"}</dd>
            {d.status && (
              <>
                <dt className="text-muted">Trips</dt>
                <dd className="font-mono">{d.status.tripCount}</dd>
              </>
            )}
          </dl>
          <OwnerPanel
            realmPath={path}
            shieldOwner={d.status?.owner ?? d.realm.owner}
            paused={(d.status?.state ?? d.realm.status) === "paused"}
            retirers={[d.realm.owner, d.admin].filter(Boolean)}
            antibodies={d.antibodies.map((a) => ({ id: a.id, status: a.status }))}
          />
          {gnoweb && (
            <a className="block text-xs text-accent underline" href={gnoweb}>
              The same status on-chain via Render()
            </a>
          )}
        </div>

        <div className="space-y-6">
          <Panel title="Trips">
            {d.trips.length === 0 ? (
              <p className="text-sm text-muted">No trips.</p>
            ) : (
              <table className="w-full text-left font-mono text-xs">
                <thead className="text-muted">
                  <tr>
                    <th className="pb-2 pr-4 font-medium">#</th>
                    <th className="pb-2 pr-4 font-medium">Rule</th>
                    <th className="pb-2 pr-4 font-medium">Height</th>
                    <th className="pb-2 font-medium">Failed tx</th>
                  </tr>
                </thead>
                <tbody>
                  {d.trips.map((t) => (
                    <tr key={t.id} className="border-t border-line">
                      <td className="py-2 pr-4">{t.id}</td>
                      <td className="py-2 pr-4">{t.ruleID}</td>
                      <td className="py-2 pr-4">#{t.height}</td>
                      <td className="py-2">
                        <a className="underline decoration-line hover:text-accent" href={d.network.explorerTx(t.txHash)}>
                          {shortHash(t.txHash)}
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
          <Panel title="Antibodies raised by attacks on this realm">
            <AntibodyTable items={d.antibodies} txUrl={d.network.explorerTx} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
