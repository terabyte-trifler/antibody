// A legitimate call from another realm passes all checks.

// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/friend
package friend

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/abtestvault"

func main(cur realm) {
	abtestvault.Do(cross(cur), 3)
	println(abtestvault.Count())
}

// Output:
// 3
