import Link from "next/link";
import { AntibodyTable } from "@/components/antibody-table";
import { Panel, Tag } from "@/components/ui";
import { getAntibodies } from "@/lib/data";

export const metadata = { title: "Antibody · Antibodies" };
export const dynamic = "force-dynamic";

export default async function Page({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const sp = await searchParams;
  const requested = Math.max(0, Math.min(1_000_000, Number.parseInt(sp.page ?? "0", 10) || 0));
  const d = await getAntibodies(requested);
  const pages = Math.max(1, Math.ceil(d.total / d.pageSize));
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Antibodies</h1>
          <p className="text-sm text-muted">
            Attacker fingerprints in the shared registry. Every subscribed realm rejects a match before its code runs.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-sm">
          <Tag tone="accent">{d.network.chainId}</Tag>
          <span className="text-muted">#{d.height}</span>
        </div>
      </div>
      <Panel title={`${d.total} total · newest first`}>
        <AntibodyTable items={d.items} txUrl={d.network.explorerTx} />
      </Panel>
      {pages > 1 && (
        <nav className="flex gap-3 text-sm" aria-label="Pages">
          {d.page > 0 && <Link className="text-accent underline" href={`/antibodies?page=${d.page - 1}`}>Newer</Link>}
          <span className="text-muted">Page {d.page + 1} of {pages}</span>
          {d.page + 1 < pages && <Link className="text-accent underline" href={`/antibodies?page=${d.page + 1}`}>Older</Link>}
        </nav>
      )}
    </div>
  );
}
