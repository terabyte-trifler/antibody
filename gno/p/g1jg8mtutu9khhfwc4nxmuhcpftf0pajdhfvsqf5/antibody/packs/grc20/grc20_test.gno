package grc20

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
type token struct {
	supply int64
	bal    map[string]int64
}

func (k *token) sum() int64 {
	var n int64
	for _, v := range k.bal {
		n += v
	}
	return n
}

// T-18 (grc20): correct transfers, mints and burns pass; seeded bugs fail.
func TestT18_GRC20Pack(t *testing.T) {
	k := &token{supply: 100, bal: map[string]int64{"a": 100}}
	s := newShield()
	p := Register(s, Config{
		TotalSupply: func() int64 { return k.supply },
		SumBalances: k.sum,
		AnyNegative: func() bool {
			for _, v := range k.bal {
				if v < 0 {
					return true
				}
			}
			return false
		},
	})
	expectOK(t, s, "transfer", func() { k.bal["a"] -= 40; k.bal["b"] += 40 })
	expectOK(t, s, "mint path", func() { k.supply += 10; k.bal["b"] += 10; p.Mint(10) })
	expectOK(t, s, "burn path", func() { k.supply -= 5; k.bal["a"] -= 5; p.Burn(5) })

	expectReject(t, s, "transfer creates tokens", "ANTIBODY:INVARIANT:grc20-supply-sum:", func() { k.bal["b"] += 1 })
	k.bal["b"] -= 1
	expectReject(t, s, "mint outside the mint path", "ANTIBODY:INVARIANT:grc20-supply-paths:", func() { k.supply += 7; k.bal["a"] += 7 })
	k.supply -= 7
	k.bal["a"] -= 7
	expectReject(t, s, "overdraw to negative", "ANTIBODY:INVARIANT:grc20-no-negative:", func() { k.bal["a"] -= 100; k.bal["b"] += 100 })
}
