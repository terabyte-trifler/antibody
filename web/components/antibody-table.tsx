import Link from "next/link";
import type { Antibody } from "@/lib/types";
import { shortAddr, shortHash, shortPath } from "@/lib/format";
import { Tag } from "./ui";

export const realmHref = (path: string) => `/realms/${path}`;

export function AntibodyTable({ items, txUrl }: { items: Antibody[]; txUrl?: (h: string) => string }) {
  if (items.length === 0) return <p className="text-sm text-muted">No antibodies yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="pb-2 pr-4 font-medium">#</th>
            <th className="pb-2 pr-4 font-medium">Caller</th>
            <th className="pb-2 pr-4 font-medium">Victim</th>
            <th className="pb-2 pr-4 font-medium">Rule</th>
            <th className="pb-2 pr-4 font-medium">Sev</th>
            <th className="pb-2 pr-4 font-medium">Status</th>
            <th className="pb-2 pr-4 font-medium">Evidence</th>
            <th className="pb-2 font-medium">Autopsy</th>
          </tr>
        </thead>
        <tbody className="font-mono text-xs">
          {items.map((a) => (
            <tr key={a.id} className="border-t border-line align-top">
              <td className="py-2 pr-4">{a.id}</td>
              <td className="py-2 pr-4">
                <span title={a.callerAddr}>{shortAddr(a.callerAddr)}</span>
                {a.callerPath && <div className="text-muted" title={a.callerPath}>via {shortPath(a.callerPath)}</div>}
                {a.parentID && <div className="text-muted">copy of #{a.parentID} (source hash)</div>}
              </td>
              <td className="py-2 pr-4">
                <Link className="underline decoration-line hover:text-accent" href={realmHref(a.victim)}>
                  {shortPath(a.victim)}
                </Link>
              </td>
              <td className="py-2 pr-4">{a.ruleID}</td>
              <td className="py-2 pr-4">{a.severity}</td>
              <td className="space-y-1 py-2 pr-4">
                <span className={a.status === "active" ? "text-accent" : "text-muted"}>{a.status}</span>
                {a.sandbox && (
                  <div>
                    <Tag tone="warn">sandbox · exp #{a.expiresAt}</Tag>
                  </div>
                )}
                {a.retireReason && <div className="text-muted">{a.retireReason}</div>}
              </td>
              <td className="py-2 pr-4">
                {txUrl ? (
                  <a className="underline decoration-line hover:text-accent" href={txUrl(a.txHash)}>
                    {shortHash(a.txHash)}
                  </a>
                ) : (
                  shortHash(a.txHash)
                )}
              </td>
              <td className="py-2">
                {a.autopsyID ? (
                  <Link className="text-accent underline" href={`/autopsy/${a.autopsyID}`}>
                    #{a.autopsyID}
                  </Link>
                ) : (
                  <span className="text-muted">pending</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
