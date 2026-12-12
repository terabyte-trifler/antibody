import Link from "next/link";
import { Panel, Tag } from "@/components/ui";
import { getNetwork, paths } from "@/lib/network";
import { shortPath } from "@/lib/format";

export const metadata = { title: "Antibody · About" };

const steps = [
  ["Block", "A protected realm checks its own invariants and rate meters after every guarded call. If one breaks, the guard panics and the whole transaction reverts, so the attacker gains nothing. This needs no watcher."],
  ["Immunize", "The watcher sees the failed transaction, pauses the realm and publishes an antibody to the shared registry. The antibody names the caller's address, the exploit realm and a fingerprint of the exploit's source."],
  ["Herd immunity", "Every realm that subscribes to the registry rejects that attacker before any code runs, including renamed copies of the exploit. This holds even for realms that were never attacked."],
  ["Autopsy", "The Medic reads the attacker's on-chain source and the victim's code and publishes a post-mortem on-chain: attack steps, root cause and a suggested fix."],
];

// FR-F-16: what Antibody is, how it works, what it trusts and its limits.
export default function Page() {
  const net = getNetwork();
  const registry = paths(net).registry;
  const gnoweb = net.gnoweb ? `${net.gnoweb}/${registry.replace(/^gno\.land\//, "")}` : "";
  const repo = process.env.NEXT_PUBLIC_REPO_URL ?? "";
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">About Antibody</h1>
        <p className="mt-2 text-sm text-muted">
          An opt-in immune system for Gno.land realms. When one realm is attacked, the exploit reverts, every subscribed realm
          becomes immune within seconds, and an autopsy written from the attacker&apos;s own source is published on-chain.
        </p>
      </div>

      <Panel title="How it works">
        <ol className="space-y-3 text-sm">
          {steps.map(([t, d], i) => (
            <li key={t} className="flex gap-3">
              <span className="font-mono text-accent">{i + 1}</span>
              <div>
                <div className="font-medium">{t}</div>
                <p className="text-muted">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel title="Why Gno">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Realm source is stored on-chain as readable Gno, so the Medic analyses the real exploit, not bytecode.</li>
          <li>A guarded realm knows exactly which user or realm called it, so antibodies can block exploit realms as well as addresses.</li>
          <li>A panic reverts the whole transaction, including state changed in other realms, so a post-call check undoes an attack.</li>
          <li>The registry renders its own dashboard through <code className="font-mono">Render()</code>; this site is a view over the same data.</li>
        </ul>
      </Panel>

      <Panel title="Trust and limits">
        <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Invariants and meters are trustless: they run inside the realm.</li>
          <li>
            Pausing and publishing antibodies depend on scoped watcher keys. Realm owners can unpause, retire false positives,
            ignore an antibody locally, and choose which reporters they trust.
          </li>
          <li>Antibody only catches what invariants describe. A bug no invariant covers gets through the first time; the blocklist then protects everyone else.</li>
          <li>Autopsies are AI-generated or rule-based. They are labelled with the model and prompt version; verify before acting.</li>
          <li>
            Gas: today a guarded call with 3 invariants, 1 meter and 1 subscription costs about 3.2× an unguarded one. A
            leaner blocklist lookup is planned for v2.
          </li>
        </ul>
      </Panel>

      <Panel title="Test only">
        <p className="text-sm text-muted">
          <Tag tone="warn">Test only</Tag> The demo and lab realms are intentionally vulnerable. The exploit realm attacks only an
          allowlist of our own realms. They exist to demonstrate the defence on testnet and hold no real value.
        </p>
      </Panel>

      <div className="flex flex-wrap gap-4 text-sm">
        {gnoweb && (
          <a className="text-accent underline" href={gnoweb}>
            Registry on gnoweb ({shortPath(registry)})
          </a>
        )}
        <Link className="text-accent underline" href="/adopt">
          Protect your realm
        </Link>
        <Link className="text-accent underline" href="/lab">
          Try the Attack Lab
        </Link>
        {repo && (
          <a className="text-accent underline" href={repo}>
            Source code
          </a>
        )}
      </div>
    </div>
  );
}
