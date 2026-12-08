// T-01: a calling realm wraps a cross-realm call in defer/recover.
// Expected: the panic crosses the realm boundary and aborts the program;
// the recover() in the caller never runs.

// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gateattacker
package gateattacker

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gatevictim"

func main(cur realm) {
	defer func() {
		r := recover()
		println("RECOVERED (guard bypassed):", r)
	}()
	gatevictim.Bump(cross(cur), true)
	println("unreachable")
}

// Error:
// ANTIBODY:INVARIANT:gate-solvency:count=1
