// /adopt quick-start (FR-F-15): the guard wiring with this network's
// import paths and watcher address filled in. Kept in sync with the
// guard API by scripts/test/adopt.sh, which compiles the generated code.
import { paths, type Network } from "./network";

export interface AdoptInput {
  owner: string; // the adopter's address (their namespace)
  name: string; // realm name, [a-z][a-z0-9_]*
}

export const OWNER_PLACEHOLDER = "g1youraddress";

export function realmPath(i: AdoptInput) {
  return `gno.land/r/${i.owner || OWNER_PLACEHOLDER}/${i.name}`;
}

export const validName = (s: string) => /^[a-z][a-z0-9_]{0,31}$/.test(s);

/** quickstart is the guarded realm skeleton: the lines marked "+" in the
 *  docs are all an adopter adds to an existing realm. */
export function quickstart(n: Network, i: AdoptInput): string {
  const p = paths(n);
  return `package ${i.name}

import (
	"${p.antibody}"
	"${p.registry}"
)

var (
	shield = antibody.New(antibody.Options{
		Owner:    address("${i.owner || OWNER_PLACEHOLDER}"),
		Guardian: address("${n.guardian}"), // the Antibody watcher may only trip
		Name:     "${i.name}",
	})
	balance int64
)

func init() {
	shield.Invariant("non-negative", func() bool { return balance >= 0 })
	shield.Subscribe("antibody", registry.IsBlocked, 1) // refuse known attackers
}

func Withdraw(cur realm, amount int64) {
	shield.Guard(0, cur, func() { balance -= amount })
}

func Trip(cur realm, reason string) { shield.Trip(0, cur, reason) }
func Unpause(cur realm)             { shield.Unpause(0, cur) }
func StatusJSON() string            { return shield.StatusJSON() }
`;
}

const q = (s: string) => `'${s.replace(/'/g, "'\\''")}'`;

function tx(n: Network) {
  return `-gas-fee 1000000ugnot -gas-wanted 50000000 -broadcast -chainid ${n.chainId} -remote ${n.rpc || "<rpc>"}`;
}

/** commands are the gnokey steps: deploy, enrol, optionally pin the watcher. */
export function commands(n: Network, i: AdoptInput, display: string) {
  const p = paths(n);
  const path = realmPath(i);
  return {
    deploy: `gnokey maketx addpkg -pkgdir ./${i.name} -pkgpath ${path} ${tx(n)} <your-key>`,
    enroll: `gnokey maketx call -pkgpath ${p.registry} -func Enroll -args ${path} -args ${q(display)} ${tx(n)} <your-key>`,
    trust: `gnokey maketx call -pkgpath ${p.registry} -func TrustReporter -args ${path} -args ${n.guardian} ${tx(n)} <your-key>`,
  };
}
