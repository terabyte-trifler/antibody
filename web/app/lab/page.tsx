import Link from "next/link";
import { realmHref } from "@/components/antibody-table";
import { LabRunner } from "@/components/lab-runner";
import { Panel, StateBadge } from "@/components/ui";
import { getLabState } from "@/lib/data";
import { problems, type LabRealm } from "@/lib/lab";

export const dynamic = "force-dynamic";
export const metadata = { title: "Antibody · Attack Lab" };

// FR-F-14, 10.3. Targets only the two lab realms (FR-F-25); the realm paths
// come from the network preset, never from the visitor.
export default async function Page() {
  const lab = await getLabState();
  const blockers = problems(lab);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Attack Lab</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Run the allowlisted exploit against a lab copy of a vault from your own wallet, watch the guard revert it, the watcher
          immunise the network, and a second protocol turn you away. Then read the autopsy.
        </p>
        <p className="mt-3 inline-block rounded border border-warn/40 bg-warn/10 px-2 py-1 text-xs font-semibold text-warn">
          TEST ONLY: intentionally vulnerable lab realms. Your address is blocked on lab realms only, and only until the sandbox
          antibody expires.
        </p>
      </div>

      {blockers.length > 0 && (
        <Panel title="Lab not ready on this network">
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </Panel>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <RealmBox label="Lab Vault" r={lab.vault} />
        <RealmBox label="Lab Lend" r={lab.lend} />
      </div>

      <LabRunner initial={lab} />
    </div>
  );
}

function RealmBox({ label, r }: { label: string; r: LabRealm }) {
  const state = r.status?.state ?? r.realm?.status;
  return (
    <div className="rounded border border-line bg-panel p-4 text-sm">
      <div className="flex items-center justify-between">
        <span className="font-semibold">{label}</span>
        {state ? <StateBadge state={state} /> : <span className="text-muted">not deployed</span>}
      </div>
      <p className="mt-1 break-all font-mono text-xs text-muted">{r.path}</p>
      {r.resetIn > 0 && <p className="mt-2 text-warn">Lab reset in {r.resetIn} blocks.</p>}
      {r.realm && (
        <Link className="mt-2 inline-block text-xs text-accent underline" href={realmHref(r.path)}>
          Realm page
        </Link>
      )}
    </div>
  );
}
