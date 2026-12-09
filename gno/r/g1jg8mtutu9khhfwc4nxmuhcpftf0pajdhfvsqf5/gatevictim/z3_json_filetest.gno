// T-05 (VM side): InfoJSON returns the envelope with the quoted note intact.

// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gatereader
package gatereader

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/gatevictim"

func main() {
	println(gatevictim.InfoJSON())
}

// Output:
// {"height":123,"data":{"count":0,"note":"TEST ONLY \"gate\" realm"}}
