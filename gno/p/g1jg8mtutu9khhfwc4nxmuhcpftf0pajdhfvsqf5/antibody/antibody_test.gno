package antibody

import (
	"chain"
	"strings"
	"testing"
)

var (
	owner    = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5")
	guardian = address("g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg")
	user     = address("g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem")
	attacker = address("g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f")
)

const (
	vaultPath   = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/vaulta"
	exploitPath = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/exploit"
)

// asUser returns the vault's cur as seen when `caller` signs a MsgCall.
func asUser(caller address) realm {
	u := testing.MakeRealm(caller, "", testing.OriginRealm())
	return testing.MakeRealm(chain.PackageAddress(vaultPath), vaultPath, u)
}

// asRealm returns the vault's cur when code realm `path` cross-calls it.
func asRealm(path string, signer address) realm {
	u := testing.MakeRealm(signer, "", testing.OriginRealm())
	r := testing.MakeRealm(chain.PackageAddress(path), path, u)
	return testing.MakeRealm(chain.PackageAddress(vaultPath), vaultPath, r)
}

func panicOf(fn func()) (msg string) {
	defer func() {
		if r := recover(); r != nil {
			msg = r.(string)
		}
	}()
	fn()
	return ""
}

func mustPanic(t *testing.T, want string, fn func()) {
	t.Helper()
	got := panicOf(fn)
	if got == "" {
		t.Fatalf("expected panic containing %q, got none", want)
	}
	if !strings.Contains(got, want) {
		t.Fatalf("panic %q does not contain %q", got, want)
	}
}

func newShield() *Shield {
	return New(Options{Owner: owner, Guardian: guardian, Name: "Vault A"})
}

// T-10: state transitions follow FR-G-02..04; the guardian cannot unpause.
func TestT10_StateMachine(t *testing.T) {
	s := newShield()
	if s.State() != Active {
		t.Fatal("new shield must be Active")
	}
	mustPanic(t, "unauthorized", func() { s.Trip(0, asUser(user), "x") })
	mustPanic(t, "unauthorized", func() { s.Trip(0, asRealm(exploitPath, guardian), "x") }) // guardian via a realm is not the guardian

	s.Trip(0, asUser(guardian), "ANTIBODY:INVARIANT:solvency:post-call check failed")
	if s.State() != Paused || s.Status().TripCount != 1 {
		t.Fatal("guardian trip must pause")
	}
	s.Trip(0, asUser(guardian), "again") // idempotent (FR-W-24)
	if s.Status().TripCount != 1 {
		t.Fatal("tripping a paused shield must be a no-op")
	}

	mustPanic(t, "owner only", func() { s.Unpause(0, asUser(guardian)) })
	mustPanic(t, "owner only", func() { s.Unpause(0, asUser(user)) })
	s.Unpause(0, asUser(owner))
	if s.State() != Active {
		t.Fatal("owner unpause must reactivate")
	}

	s.Trip(0, asUser(owner), "owner drill")
	if s.State() != Paused {
		t.Fatal("owner may trip")
	}
	s.Retire(0, asUser(owner))
	mustPanic(t, "retired", func() { s.Unpause(0, asUser(owner)) })
	mustPanic(t, "ANTIBODY:PAUSED:breaker:retired", func() { s.Guard(0, asUser(user), func() {}) })
}

func TestT10_OwnerAdmin(t *testing.T) {
	s := newShield()
	mustPanic(t, "owner only", func() { s.SetGuardian(0, asUser(guardian), user) })
	s.SetGuardian(0, asUser(owner), user)
	if s.Guardian() != user {
		t.Fatal("guardian not rotated")
	}
	mustPanic(t, "unauthorized", func() { s.Trip(0, asUser(guardian), "old guardian") })
	s.TransferOwner(0, asUser(owner), user)
	mustPanic(t, "owner only", func() { s.Unpause(0, asUser(owner)) })
}

// T-11: an invariant failure rejects with INVARIANT and the right rule id,
// and invariants run in registration order, stopping at the first failure.
func TestT11_InvariantRejects(t *testing.T) {
	s := newShield()
	assets, liabilities := int64(100), int64(100)
	var order []string
	s.Invariant("solvency", func() bool { order = append(order, "solvency"); return assets >= liabilities })
	s.Invariant("never-reached", func() bool { order = append(order, "never-reached"); return true })

	s.Guard(0, asUser(user), func() { assets -= 10; liabilities -= 10 })
	if s.Status().Invariants[0].LastResult != "pass" {
		t.Fatal("passing call must record pass")
	}

	order = nil
	mustPanic(t, "ANTIBODY:INVARIANT:solvency:", func() {
		s.Guard(0, asRealm(exploitPath, attacker), func() { assets -= 50 })
	})
	if len(order) != 1 {
		t.Fatalf("evaluation must stop at the first failure, ran %v", order)
	}

	s.SetInvariantEnabled(0, asUser(owner), "solvency", false)
	s.Guard(0, asUser(user), func() { assets -= 1 }) // disabled invariants are skipped
	mustPanic(t, "duplicate", func() { s.Invariant("never-reached", func() bool { return true }) })
	mustPanic(t, "must use", func() { s.Invariant("Bad_ID", func() bool { return true }) })
}

// T-12: every rejection code produces ANTIBODY:<CODE>:<rule>:<detail>.
func TestT12_MessageFormat(t *testing.T) {
	s := newShield()
	m := s.Meter("withdraw", 10, 100)
	ok := true
	s.Invariant("ok", func() bool { return ok })
	s.Subscribe("registry", func(addr address, path string, minSev int) (bool, string) {
		return addr == attacker, "7"
	}, 1)

	cases := []struct {
		name, prefix string
		fn           func()
	}{
		{"invariant", "ANTIBODY:INVARIANT:ok:", func() { s.Guard(0, asUser(user), func() { ok = false }) }},
		{"rate", "ANTIBODY:RATE:withdraw:used=101 limit=100", func() { s.Guard(0, asUser(user), func() { m.Add(101) }) }},
		{"blocked", "ANTIBODY:BLOCKED:7:caller " + attacker.String(), func() { s.Guard(0, asUser(attacker), func() {}) }},
	}
	for _, c := range cases {
		ok = true
		got := panicOf(c.fn)
		if !strings.HasPrefix(got, c.prefix) {
			t.Errorf("%s: got %q, want prefix %q", c.name, got, c.prefix)
		}
		if strings.Count(got, ":") < 3 {
			t.Errorf("%s: %q lacks four fields", c.name, got)
		}
	}
	s.Trip(0, asUser(guardian), "ANTIBODY:INVARIANT:ok:x")
	got := panicOf(func() { s.Guard(0, asUser(user), func() {}) })
	if !strings.HasPrefix(got, "ANTIBODY:PAUSED:breaker:paused: ANTIBODY:INVARIANT:ok:x") {
		t.Errorf("paused: got %q", got)
	}
	if s.Status().Invariants[0].LastResult != "fail" {
		t.Error("a trip naming an invariant must mark it failed")
	}
}

// T-13: a meter rejects when the window sum exceeds its limit, and old
// buckets expire.
func TestT13_MeterWindow(t *testing.T) {
	s := newShield()
	m := s.Meter("withdraw-10blk", 10, 100)
	testing.SetHeight(1000)
	for i := 0; i < 5; i++ { // 5 x 20 = 100: at the limit, allowed
		s.Guard(0, asUser(user), func() { m.Add(20) })
		testing.SkipHeights(1)
	}
	if m.Used() != 100 {
		t.Fatalf("used = %d, want 100", m.Used())
	}
	mustPanic(t, "ANTIBODY:RATE:withdraw-10blk:used=101", func() {
		s.Guard(0, asUser(attacker), func() { m.Add(1) })
	})

	// Unit tests do not revert like a transaction, so the rejected Add(1) at
	// h=1005 stays recorded here (on-chain it would be undone).
	testing.SkipHeights(5) // now h=1010: window (1000, 1010] drops the h=1000 bucket
	if m.Used() != 81 {
		t.Fatalf("after expiry used = %d, want 81 (4x20 + the unreverted 1)", m.Used())
	}
	s.Guard(0, asUser(user), func() { m.Add(19) }) // back to exactly the limit

	testing.SkipHeights(100)
	if m.Used() != 0 {
		t.Fatalf("all buckets must expire, used = %d", m.Used())
	}
	s.Guard(0, asUser(user), func() { m.Add(1) })
	if len(m.buckets) != 1 {
		t.Fatalf("expired buckets must be pruned on Add, have %d", len(m.buckets))
	}

	m.Add(int64(^uint64(0) >> 1)) // saturates instead of wrapping
	if m.Used() < 0 {
		t.Fatal("meter overflowed")
	}
	mustPanic(t, "windowBlocks", func() { s.Meter("too-long", MaxWindowBlocks+1, 1) })
	mustPanic(t, "negative", func() { m.Add(-1) })
}

// T-13b: 50 small withdrawals each under any single-call check still trip
// the meter before cumulative loss passes the limit (TH-05, T-21 preview).
func TestT13_SlowDrain(t *testing.T) {
	s := newShield()
	m := s.Meter("withdraw", 10, 1000)
	testing.SetHeight(2000)
	drained := int64(0)
	for i := 0; i < 50; i++ {
		msg := panicOf(func() { s.Guard(0, asUser(attacker), func() { m.Add(30); drained += 30 }) })
		if msg != "" {
			drained -= 30 // the rejected call reverts on-chain
			break
		}
	}
	if drained > 1000 {
		t.Fatalf("drained %d past the 1000 limit", drained)
	}
	if drained != 990 {
		t.Fatalf("drained = %d, want 990 (33 calls of 30)", drained)
	}
}

// T-14: Trip never touches balances or realm state; only the owner unpauses.
func TestT14_TripIsNonCustodial(t *testing.T) {
	s := newShield()
	balance := int64(5000)
	s.Invariant("solvency", func() bool { return balance >= 0 })
	s.Trip(0, asUser(guardian), "suspicious")
	if balance != 5000 {
		t.Fatal("trip changed state it does not own")
	}
	mustPanic(t, "ANTIBODY:PAUSED", func() { s.Guard(0, asUser(user), func() { balance -= 1 }) })
	mustPanic(t, "owner only", func() { s.Unpause(0, asUser(guardian)) })
	s.Unpause(0, asUser(owner))
	s.Guard(0, asUser(user), func() { balance -= 1 })
	if balance != 4999 {
		t.Fatal("guarded call must run after unpause")
	}
}

// FR-G-31..33: subscriptions see the right caller identity and honour
// minSeverity and local overrides.
func TestSubscriptionIdentityAndIgnore(t *testing.T) {
	s := newShield()
	var gotAddr address
	var gotPath string
	var gotSev int
	s.Subscribe("registry", func(addr address, path string, minSev int) (bool, string) {
		gotAddr, gotPath, gotSev = addr, path, minSev
		return path == exploitPath, "3"
	}, 2)

	s.Guard(0, asUser(user), func() {})
	if gotAddr != user || gotPath != "" || gotSev != 2 {
		t.Fatalf("user call: got (%s, %q, %d)", gotAddr, gotPath, gotSev)
	}
	mustPanic(t, "ANTIBODY:BLOCKED:3:", func() { s.Guard(0, asRealm(exploitPath, user), func() {}) })
	if gotAddr != chain.PackageAddress(exploitPath) || gotPath != exploitPath {
		t.Fatalf("realm call: got (%s, %q)", gotAddr, gotPath)
	}

	mustPanic(t, "owner only", func() { s.Ignore(0, asUser(guardian), "3") })
	s.Ignore(0, asUser(owner), "3")
	s.Guard(0, asRealm(exploitPath, user), func() {}) // overridden locally
	s.Unignore(0, asUser(owner), "3")
	mustPanic(t, "ANTIBODY:BLOCKED:3:", func() { s.Guard(0, asRealm(exploitPath, user), func() {}) })

	mustPanic(t, "minSeverity", func() { s.Subscribe("other", func(address, string, int) (bool, string) { return false, "" }, 4) })
	mustPanic(t, "duplicate", func() { s.Subscribe("registry", func(address, string, int) (bool, string) { return false, "" }, 1) })
}

// FR-G-14: nested guarded calls check invariants once, at the outermost exit,
// and a panic inside fn leaves the nesting depth intact.
func TestNesting(t *testing.T) {
	s := newShield()
	checks := 0
	x := 0
	s.Invariant("count", func() bool { checks++; return x >= 0 })
	s.Guard(0, asUser(user), func() {
		x--                                      // temporarily violates the invariant...
		s.Guard(0, asUser(user), func() { x++ }) // ...inner guard does not check
		x++
	})
	if checks != 1 {
		t.Fatalf("invariants ran %d times, want 1", checks)
	}
	panicOf(func() { s.Guard(0, asUser(user), func() { panic("boom") }) })
	if s.depth != 0 {
		t.Fatalf("depth = %d after a panicking fn", s.depth)
	}
}

func TestStatusJSONAndBanner(t *testing.T) {
	testing.SetHeight(42)
	s := newShield()
	m := s.Meter("withdraw", 10, 100)
	s.Invariant("solvency", func() bool { return true })
	s.Guard(0, asUser(user), func() { m.Add(7) })
	want := `{"height":42,"data":{"name":"Vault A","state":"active","owner":"` + owner.String() +
		`","guardian":"` + guardian.String() + `","invariants":[{"id":"solvency","enabled":true,"lastResult":"pass"}],` +
		`"meters":[{"id":"withdraw","enabled":true,"windowBlocks":10,"limit":100,"used":7}],` +
		`"tripCount":0,"lastTripReason":"","lastTripHeight":0}}`
	if got := s.StatusJSON(); got != want {
		t.Fatalf("StatusJSON\n got %s\nwant %s", got, want)
	}
	if s.Banner() != "" {
		t.Fatal("active shield must have no banner")
	}
	s.Trip(0, asUser(guardian), "ANTIBODY:INVARIANT:solvency:`code`\nbreak")
	b := s.Banner()
	if !strings.Contains(b, "PAUSED by Antibody") || strings.Contains(b, "`code`") || strings.Contains(b, "\nbreak") {
		t.Fatalf("banner not sanitized: %q", b)
	}
	if !strings.Contains(s.StatusMarkdown(), "🔴 Paused") {
		t.Fatal("status markdown must label the paused state")
	}
}

func TestNewValidates(t *testing.T) {
	mustPanic(t, "Owner", func() { New(Options{}) })
	mustPanic(t, "Guardian", func() { New(Options{Owner: owner, Guardian: "nope"}) })
}

// FR-G-15: trusted helper realms skip antibody checks but never invariants.
func TestTrustedCaller(t *testing.T) {
	s := newShield()
	const helper = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/vaulthelper"
	ok := true
	s.Invariant("ok", func() bool { return ok })
	s.Subscribe("registry", func(addr address, path string, minSev int) (bool, string) { return true, "9" }, 1)
	s.TrustCaller(helper)

	s.Guard(0, asRealm(helper, user), func() {}) // trusted: BLOCKED skipped
	mustPanic(t, "ANTIBODY:BLOCKED:9:", func() { s.Guard(0, asRealm(exploitPath, user), func() {}) })
	mustPanic(t, "ANTIBODY:BLOCKED:9:", func() { s.Guard(0, asUser(user), func() {}) }) // users are never trusted
	mustPanic(t, "ANTIBODY:INVARIANT:ok:", func() { s.Guard(0, asRealm(helper, user), func() { ok = false }) })
	ok = true

	mustPanic(t, "owner only", func() { s.UntrustCaller(0, asUser(guardian), helper) })
	s.UntrustCaller(0, asUser(owner), helper)
	mustPanic(t, "ANTIBODY:BLOCKED:9:", func() { s.Guard(0, asRealm(helper, user), func() {}) })
	mustPanic(t, "realm path", func() { s.TrustCaller("") })
}

type fakeBreaker struct {
	paused bool
	trips  []string
}

func (b *fakeBreaker) IsPaused() bool     { return b.paused }
func (b *fakeBreaker) Trip(reason string) { b.paused = true; b.trips = append(b.trips, reason) }

// FR-G-40: a delegated breaker pauses guarded calls and receives trips.
func TestExternalBreaker(t *testing.T) {
	s := newShield()
	b := &fakeBreaker{}
	s.SetBreaker(b)
	s.Guard(0, asUser(user), func() {})

	b.paused = true // paused by its own owner, e.g. a KilnSwitch guardian
	if !s.IsPaused() || s.Status().State != Paused {
		t.Fatal("external pause must show as paused")
	}
	mustPanic(t, "ANTIBODY:PAUSED:external-breaker:", func() { s.Guard(0, asUser(user), func() {}) })
	b.paused = false

	s.Trip(0, asUser(guardian), "ANTIBODY:INVARIANT:x:y")
	if len(b.trips) != 1 || b.trips[0] != "ANTIBODY:INVARIANT:x:y" {
		t.Fatalf("trip must propagate to the breaker, got %v", b.trips)
	}
	s.Unpause(0, asUser(owner)) // own state only; the external breaker keeps its own rules
	mustPanic(t, "ANTIBODY:PAUSED:external-breaker:", func() { s.Guard(0, asUser(user), func() {}) })
	s.SetBreaker(nil)
	s.Guard(0, asUser(user), func() {})
}
