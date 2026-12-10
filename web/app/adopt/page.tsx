import { AdoptKit } from "@/components/adopt-kit";
import { getNetwork } from "@/lib/network";

export const metadata = { title: "Antibody · Adopt Antibody" };

// FR-F-15, FR-F-32: quick-start with this network's import paths, gnokey
// steps, and an optional Adena-signed Enroll.
export default function Page() {
  const n = getNetwork();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Adopt Antibody</h1>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Protect a realm on <span className="font-mono">{n.chainId}</span> in four steps. Once enrolled, a broken invariant
          reverts the attack, the watcher pauses your realm, and the attacker is refused by every subscribed protocol, yours
          included.
        </p>
      </div>
      <AdoptKit />
    </div>
  );
}
