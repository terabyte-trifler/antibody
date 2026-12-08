// Control: a successful cross call persists state.

// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gateattacker
package gateattacker

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gatevictim"

func main(cur realm) {
	gatevictim.Bump(cross(cur), false)
	println(gatevictim.Count())
}

// Output:
// 1
