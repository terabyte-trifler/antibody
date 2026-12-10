package vault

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


// fixture: a share vault; bug toggles the floor-rounded zero-share withdraw.
type fx struct{ held, book, shares int64 }

func setup() (*antibody.Shield, *fx, *Pack) {
	s := newShield()
	f := &fx{}
	p := Register(s, Config{
		Assets:      func() int64 { return f.held },
		TotalShares: func() int64 { return f.shares },
		Liabilities: func() int64 { return f.book },
		WithdrawWindow: 10, WithdrawLimit: 500,
	})
	return s, f, p
}

func (f *fx) deposit(n int64) {
	if f.shares == 0 {
		f.shares += n / 100
	} else {
		f.shares += n * f.shares / f.held
	}
	f.held += n
	f.book += n
}

// T-18 (vault): correct behaviour passes, the seeded rounding bug fails.
func TestT18_VaultPack(t *testing.T) {
	s, f, p := setup()
	expectOK(t, s, "first deposit", func() { f.deposit(1000) })           // 10 shares @100
	expectOK(t, s, "second deposit", func() { f.deposit(550) })           // 5 shares
	expectOK(t, s, "yield raises price", func() { f.held += 150; f.book += 150 }) // 1700/15
	expectOK(t, s, "fair redeem (floor amount)", func() {
		amt := 3 * f.held / f.shares
		f.held -= amt
		f.book -= amt
		f.shares -= 3
		p.Withdraws.Add(amt)
	})
	// Seeded bug: withdraw an amount below one share's price, burn floor(0) shares.
	amt := f.held/f.shares - 1
	expectReject(t, s, "zero-share withdraw", "ANTIBODY:INVARIANT:vault-solvency:", func() {
		f.held -= amt
		f.book -= amt
	})
	f.held += amt // unit tests do not revert state; undo by hand
	f.book += amt
	// Seeded bug 2: the realm books a liability it does not hold.
	expectReject(t, s, "unbacked liability", "ANTIBODY:INVARIANT:vault-backing:", func() { f.book += 1 })
	f.book -= 1
	expectOK(t, s, "healthy again", func() {})
}

func TestVaultFeeEventAndMeter(t *testing.T) {
	s, f, p := setup()
	expectOK(t, s, "deposit", func() { f.deposit(1000) })
	expectReject(t, s, "undeclared fee", "ANTIBODY:INVARIANT:vault-solvency:", func() { f.held -= 10; f.book -= 10 })
	f.held, f.book = 1000, 1000
	expectOK(t, s, "declared fee", func() { f.held -= 10; f.book -= 10; p.FeeEvent() })
	if a, sh := p.HighWater(); a != 990 || sh != 10 {
		t.Fatalf("high water = %d/%d", a, sh)
	}
	expectOK(t, s, "empty vault resets the mark", func() { f.held, f.book, f.shares = 0, 0, 0 })
	if a, sh := p.HighWater(); a != 0 || sh != 0 {
		t.Fatal("empty vault must reset the high-water mark")
	}
	expectOK(t, s, "withdraw 400", func() { p.Withdraws.Add(400) })
	expectReject(t, s, "withdraw past meter", "ANTIBODY:RATE:withdraw:", func() { p.Withdraws.Add(200) }) // unit tests keep the 200: last
}
