package escrow

import (
	"chain"
	"strings"
	"testing"

	"gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody"
)

var (
	owner = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	user  = address("g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem")
)

const realmPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/packtest"

func asUser() realm {
	u := testing.MakeRealm(user, "", testing.OriginRealm())
	return testing.MakeRealm(chain.PackageAddress(realmPath), realmPath, u)
}

func newShield() *antibody.Shield {
	return antibody.New(antibody.Options{Owner: owner, Name: "packtest"})
}

// rejection runs fn under the guard and returns the ANTIBODY message, or "".
func rejection(s *antibody.Shield, fn func()) (msg string) {
	defer func() {
		if r := recover(); r != nil {
			msg = r.(string)
		}
	}()
	s.Guard(0, asUser(), fn)
	return ""
}

func expectOK(t *testing.T, s *antibody.Shield, what string, fn func()) {
	t.Helper()
	if m := rejection(s, fn); m != "" {
		t.Fatalf("%s: unexpected rejection %s", what, m)
	}
}

func expectReject(t *testing.T, s *antibody.Shield, what, want string, fn func()) {
	t.Helper()
	m := rejection(s, fn)
	if !strings.HasPrefix(m, want) {
		t.Fatalf("%s: got %q, want prefix %q", what, m, want)
	}
}
// T-18 (escrow): correct open/release passes; seeded bugs fail.
func TestT18_EscrowPack(t *testing.T) {
	var held int64
	s := newShield()
	p := Register(s, func() int64 { return held })
	expectOK(t, s, "open two", func() { held += 150; p.Open("1", 100); p.Open("2", 50) })
	expectOK(t, s, "release 1 in full", func() { held -= 100; p.Release("1", 100) })
	if p.OpenTotal() != 50 {
		t.Fatalf("open = %d", p.OpenTotal())
	}
	expectReject(t, s, "release twice", "ANTIBODY:INVARIANT:escrow-release-once:", func() { held -= 100; p.Release("1", 100) })
	held += 100
	expectReject(t, s, "overpay", "ANTIBODY:INVARIANT:escrow-payout:", func() { held -= 80; p.Release("2", 80) })
	held += 80
	expectReject(t, s, "escrow opened without the funds", "ANTIBODY:INVARIANT:escrow-locked:", func() { p.Open("3", held+1) })
}
