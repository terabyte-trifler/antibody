// T-01 with the real guard: a calling realm recovers the guard's INVARIANT
// panic; the transaction must still abort.

// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/attacker
package attacker

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/abtestvault"

func main(cur realm) {
	defer func() {
		r := recover()
		println("RECOVERED (guard bypassed):", r)
	}()
	abtestvault.Do(cross(cur), 150)
	println("unreachable")
}

// Error:
// ANTIBODY:INVARIANT:within-capacity:post-call check failed
