// Package abtestregistry is a TEST ONLY stand-in for r/<ns>/registry, used
// by phase-1 integration tests until the real registry lands (phase 2).
// Only the owner key can block addresses.
package abtestregistry

import "strconv"

const owner = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")

var (
	blocked = map[address]string{} // caller address -> antibody id
	nextID  = 1
)

// Block marks addr as blocked and returns the new antibody id. Owner only.
func Block(cur realm, addr address) string {
	if cur.Previous().Address() != owner {
		panic("abtestregistry: owner only")
	}
	id := strconv.Itoa(nextID)
	nextID++
	blocked[addr] = id
	return id
}

// Unblock removes addr. Owner only.
func Unblock(cur realm, addr address) {
	if cur.Previous().Address() != owner {
		panic("abtestregistry: owner only")
	}
	delete(blocked, addr)
}

// IsBlocked matches antibody.BlockCheck; every test antibody has severity 3.
func IsBlocked(addr address, realmPath string, minSeverity int) (bool, string) {
	id, ok := blocked[addr]
	return ok && minSeverity <= 3, id
}

func Render(_ string) string {
	return "# abtestregistry (TEST ONLY)\n\nblocked addresses: " + strconv.Itoa(len(blocked)) + "\n"
}
