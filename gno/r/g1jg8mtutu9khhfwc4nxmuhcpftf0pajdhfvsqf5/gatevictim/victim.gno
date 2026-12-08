// Package gatevictim is a TEST ONLY realm for the day-1 gate (T-01..T-03).
// Bump mutates state and then, if fail is true, panics with an
// ANTIBODY-formatted message, mimicking a guard rejection after fn ran.
package gatevictim

import "strconv"

var count int

func Bump(cur realm, fail bool) {
	count++
	if fail {
		panic("ANTIBODY:INVARIANT:gate-solvency:count=" + strconv.Itoa(count))
	}
}

func Count() int { return count }

func Render(_ string) string {
	return "# Gate victim (TEST ONLY)\n\ncount: " + strconv.Itoa(count) + "\n"
}
