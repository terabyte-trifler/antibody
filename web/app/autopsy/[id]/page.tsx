import Link from "next/link";
import { realmHref } from "@/components/antibody-table";
import { Markdown } from "@/components/markdown";
import { OwnerPanel } from "@/components/owner-panel";
import { Panel, Tag } from "@/components/ui";
import { getAutopsy } from "@/lib/data";
import { shortAddr, shortPath } from "@/lib/format";
import { paths } from "@/lib/network";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: `Antibody · Autopsy #${(await params).id}` };
}

// Autopsy text comes from a reporter and quotes attacker source: it goes
// through the safe Markdown subset (no raw HTML, http(s) links only,
// no images), never innerHTML (FR-F-40, T-53).
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const d = await getAutopsy(id);
  if (!d.autopsy) {
    return (
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">Autopsy not found</h1>
        <Link className="text-accent underline" href="/antibodies">All antibodies</Link>
      </div>
    );
  }
  const a = d.antibody;
  const reg = paths(d.network).registry.replace(/^gno\.land\//, "");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Autopsy #{d.autopsy.id}</h1>
        <p className="mt-1 text-sm text-muted">
          AI-generated; verify before acting. Model <code className="font-mono">{d.autopsy.model}</code>, prompt{" "}
          <code className="font-mono">{d.autopsy.promptVersion}</code>, block #{d.autopsy.createdAt}.
        </p>
      </div>
      {a && (
        <div className="flex flex-wrap gap-2 font-mono text-xs">
          <Tag tone="accent">antibody #{a.id}</Tag>
          <Tag>rule {a.ruleID}</Tag>
          <Link href={realmHref(a.victim)} className="underline">victim {shortPath(a.victim)}</Link>
          <span title={a.callerAddr}>caller {shortAddr(a.callerAddr)}</span>
          {a.callerPath && <span title={a.callerPath}>via {shortPath(a.callerPath)}</span>}
          <a className="underline" href={d.network.explorerTx(a.txHash)}>failed tx</a>
        </div>
      )}
      {a && a.status === "active" && (
        <OwnerPanel realmPath={a.victim} retirers={d.retirers} antibodies={[{ id: a.id, status: a.status }]} />
      )}
      <Panel title="Report">
        <Markdown source={d.autopsy.markdown} />
      </Panel>
      {d.autopsy.addenda.map((ad, i) => (
        <Panel key={i} title={`Addendum · block #${ad.height}`}>
          <Markdown source={ad.markdown} />
        </Panel>
      ))}
      {d.network.gnoweb && (
        <a className="text-xs text-accent underline" href={`${d.network.gnoweb}/${reg}:autopsy/${d.autopsy.id}`}>
          The same autopsy on-chain via Render()
        </a>
      )}
    </div>
  );
}
