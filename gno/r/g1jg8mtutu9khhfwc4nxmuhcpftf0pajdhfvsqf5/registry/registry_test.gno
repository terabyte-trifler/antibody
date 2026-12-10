package registry

import (
	"strings"
	"testing"
)

var (
	adminAddr = address("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5") // also owns r/<ns>/...
	teamB     = address("g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f") // owns r/<ns-b>/...
	watcher   = address("g1d598tyfatprdstalqutk62cnzpm3thvyy9mypg") // reporter from init
	stranger  = address("g1w4qqmxdk59xsh3x5hnp2z78s4ymyva8pnenfem")
	attacker  = address("g1sj8xzw3sg9d4ejp8vtwgqfz2pq2x085g2gjp9e")
)

const (
	vaultA   = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/vaulta"
	vaultB   = "gno.land/r/g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f/lendb"
	labVault = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/labvault"
	exploit  = "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/exploit"
)

// testing.SetRealm affects only the calling frame, so tests call it inline.

func aborts(t *testing.T, want string, fn func()) {
	t.Helper()
	r := revive(fn)
	if r == nil {
		t.Fatalf("expected abort containing %q, got none", want)
	}
	msg, _ := r.(string)
	if e, ok := r.(error); ok {
		msg = e.Error()
	}
	if !strings.Contains(msg, want) {
		t.Fatalf("abort %q does not contain %q", msg, want)
	}
}

// Enrolment rules (FR-R-01): namespace owner, the realm itself, or admin.
func TestEnroll(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "unauthorized", func() { Enroll(cross(cur), vaultB, "Vault B") })
	aborts(t, "realm path", func() { Enroll(cross(cur), "gno.land/r/demo/x", "x") })

	testing.SetRealm(testing.NewUserRealm(teamB))
	Enroll(cross(cur), vaultB, "Vault B")
	aborts(t, "already enrolled", func() { Enroll(cross(cur), vaultB, "again") })

	testing.SetRealm(testing.NewCodeRealm(vaultA)) // self-enrolment from the realm's init
	Enroll(cross(cur), vaultA, "Vault A")

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	Enroll(cross(cur), labVault, "Lab Vault")
	SetLab(cross(cur), labVault, true)

	if mustRealm(vaultB).Owner != teamB || mustRealm(vaultA).Owner != adminAddr {
		t.Fatal("owner must be the namespace address")
	}
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "admin only", func() { SetLab(cross(cur), vaultB, true) })
}

// T-15: non-reporters cannot publish; publishing needs an enrolled victim
// and a failed tx hash (FR-R-10, FR-R-11, TH-02).
func TestT15_PublishRequiresEvidence(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "reporter only", func() { Publish(cross(cur), attacker, exploit, "", vaultA, "vault-solvency", 3, "tx1") })

	testing.SetRealm(testing.NewUserRealm(watcher))
	aborts(t, "not enrolled", func() {
		Publish(cross(cur), attacker, exploit, "", "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/unknown", "r", 3, "tx1")
	})
	aborts(t, "evidence required", func() { Publish(cross(cur), attacker, exploit, "", vaultA, "vault-solvency", 3, "") })
	aborts(t, "severity", func() { Publish(cross(cur), attacker, exploit, "", vaultA, "vault-solvency", 4, "tx1") })

	id := Publish(cross(cur), attacker, exploit, "ast:abc", vaultA, "vault-solvency", 3, "tx1")
	if id != "1" {
		t.Fatalf("first antibody id = %s", id)
	}
	if again := Publish(cross(cur), attacker, exploit, "ast:abc", vaultA, "vault-solvency", 3, "tx1-retry"); again != id {
		t.Fatalf("republishing an active fingerprint must return %s, got %s (FR-W-24)", id, again)
	}

	if ok, got := IsBlocked(attacker, "", 1); !ok || got != id {
		t.Fatal("caller address must be blocked")
	}
	other := address("g1ck0kg3qr5ljfzy6nn4g50xye8umeqgqteeexcv")
	if ok, got := IsBlocked(other, exploit, 1); !ok || got != id {
		t.Fatal("any signer calling through the exploit realm must be blocked (path index)")
	}
	if ok, _ := IsBlocked(stranger, "", 1); ok {
		t.Fatal("unrelated address blocked")
	}

	testing.SetRealm(testing.NewUserRealm(adminAddr))
	AddReporter(cross(cur), stranger)
	testing.SetRealm(testing.NewUserRealm(stranger))
	low := Publish(cross(cur), other, "", "", vaultB, "lend-solvency", 1, "tx2")
	if ok, _ := IsBlocked(other, "", 2); ok {
		t.Fatal("severity 1 antibody must not block a minSeverity 2 subscriber")
	}
	if ok, got := IsBlocked(other, "", 1); !ok || got != low {
		t.Fatal("severity filter wrong")
	}
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	RemoveReporter(cross(cur), stranger)
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "reporter only", func() { Publish(cross(cur), other, "", "", vaultB, "x", 1, "tx3") })
}

// T-16: retired antibodies stop blocking; only the victim owner or admin
// may retire; the reporter's false-positive count rises (FR-R-15, FR-R-17).
func TestT16_Retire(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(watcher))
	id := Publish(cross(cur), stranger, "", "", vaultB, "lend-solvency", 2, "tx-fp")

	testing.SetRealm(testing.NewUserRealm(watcher)) // reporters cannot retire
	aborts(t, "victim owner or admin", func() { Retire(cross(cur), id, "false positive") })
	testing.SetRealm(testing.NewUserRealm(teamB))
	aborts(t, "reason", func() { Retire(cross(cur), id, "") })
	before := reporters.Get(watcher.String()).(*Reporter).Retired
	Retire(cross(cur), id, "false positive: integration test key")
	if ok, _ := IsBlocked(stranger, "", 1); ok {
		t.Fatal("retired antibody still blocks")
	}
	if reporters.Get(watcher.String()).(*Reporter).Retired != before+1 {
		t.Fatal("reporter false-positive count not incremented")
	}
	Retire(cross(cur), id, "again") // idempotent
}

// T-17: lab antibodies are sandboxed, carry an expiry <= labMaxExpiry and
// stop blocking when it passes; normal antibodies never expire (FR-R-14, 18).
func TestT17_SandboxExpiry(cur realm, t *testing.T) {
	visitor := address("g1znn4mm7wmrcl8t34aer8rw2f5zge5ykxlqd4q0")
	testing.SetHeight(5000)
	testing.SetRealm(testing.NewUserRealm(watcher))
	id := Publish(cross(cur), visitor, exploit, "", labVault, "vault-solvency", 3, "tx-lab")
	a := getAntibody(id)
	if !a.Sandbox || a.ExpiresAt == 0 || a.ExpiresAt-a.CreatedAt > labMaxExpiry {
		t.Fatalf("lab antibody must be sandboxed with expiry <= %d: %+v", labMaxExpiry, a)
	}
	if ok, _ := IsBlocked(visitor, "", 1); !ok {
		t.Fatal("sandbox antibody must block before expiry")
	}
	testing.SkipHeights(labMaxExpiry)
	if ok, got := IsBlocked(visitor, "", 1); ok && got == id {
		t.Fatal("expired sandbox antibody still blocks")
	}
	if a.displayStatus(5000+labMaxExpiry) != StatusExpired {
		t.Fatal("expired antibody must display as expired")
	}
	if getAntibody("1").ExpiresAt != 0 {
		t.Fatal("non-lab antibody must not expire")
	}
}

// Trips, status and autopsies (FR-R-20..23).
func TestTripsAndAutopsy(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "reporter only", func() { LogTrip(cross(cur), vaultA, "vault-solvency", "tx1", 10) })
	testing.SetRealm(testing.NewUserRealm(watcher))
	tid := LogTrip(cross(cur), vaultA, "vault-solvency", "tx1", 10)
	if LogTrip(cross(cur), vaultA, "vault-solvency", "tx1", 10) != tid {
		t.Fatal("same tx hash must return the same trip (FR-W-24)")
	}
	if r := mustRealm(vaultA); r.Status != StatusPaused || r.LastTripID != tid {
		t.Fatal("trip must mark the realm paused")
	}
	if trips24h() < 1 {
		t.Fatal("trip not counted in 24 h")
	}
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "unauthorized", func() { MarkActive(cross(cur), vaultA) })
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	MarkActive(cross(cur), vaultA) // admin also owns vaultA's namespace
	testing.SetRealm(testing.NewUserRealm(watcher))
	CountBlocked(cross(cur), vaultB, 3)

	aborts(t, "bytes", func() { AttachAutopsy(cross(cur), "1", strings.Repeat("x", MaxAutopsySize+1), "m", "v1") })
	aid := AttachAutopsy(cross(cur), "1", "## Summary\nRounding bug.", "claude-opus-5-5", "medic-v1")
	aborts(t, "already attached", func() { AttachAutopsy(cross(cur), "1", "again", "m", "v1") })
	AddAddendum(cross(cur), aid, "Root cause confirmed.")
	if getAntibody("1").AutopsyID != aid || len(getAutopsy(aid).Addenda) != 1 {
		t.Fatal("autopsy not linked")
	}
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "reporter only", func() { AddAddendum(cross(cur), aid, "spam") })
}

// T-19: every JSON getter returns the envelope with the documented fields.
func TestT19_JSONGetters(cur realm, t *testing.T) {
	testing.SetHeight(7000)
	stats := StatsJSON()
	if !strings.HasPrefix(stats, `{"height":7000,"data":{"protectedRealms":3,"activeAntibodies":`) ||
		!strings.Contains(stats, `"blockedCalls":3}}`) {
		t.Fatalf("StatsJSON = %s", stats)
	}
	want := `{"height":7000,"data":{"id":"1","callerAddr":"` + attacker.String() + `","callerPath":"` + exploit +
		`","sourceHash":"ast:abc","victim":"` + vaultA + `","ruleID":"vault-solvency","severity":3,"status":"active",` +
		`"sandbox":false,"expiresAt":0,"reporter":"` + watcher.String() + `","txHash":"tx1","createdAt":`
	if got := GetAntibodyJSON("1"); !strings.HasPrefix(got, want) || !strings.HasSuffix(got, `"autopsyID":"1","retireReason":"","parentID":""}}`) {
		t.Fatalf("GetAntibodyJSON\n got %s\nwant prefix %s", got, want)
	}
	if got := GetAntibodyJSON("999"); got != `{"height":7000,"data":null}` {
		t.Fatalf("missing antibody: %s", got)
	}
	list := ListAntibodiesJSON(0)
	if !strings.HasPrefix(list, `{"height":7000,"data":{"page":0,"total":4,"items":[{"id":"4"`) {
		t.Fatalf("ListAntibodiesJSON newest first: %s", list)
	}
	if got := ListAntibodiesJSON(1); got != `{"height":7000,"data":{"page":1,"total":4,"items":[]}}` {
		t.Fatalf("empty page: %s", got)
	}
	if got := ListTripsJSON(0); !strings.Contains(got, `"items":[{"id":"1","victim":"`+vaultA+`","ruleID":"vault-solvency","txHash":"tx1","height":10,"reporter":"`+watcher.String()+`"}]`) {
		t.Fatalf("ListTripsJSON = %s", got)
	}
	realmsJSON := RealmsJSON()
	if !strings.Contains(realmsJSON, `{"path":"`+labVault+`","name":"Lab Vault","owner":"`+adminAddr.String()+`","enrolledAt":`) ||
		!strings.Contains(realmsJSON, `"lab":true`) {
		t.Fatalf("RealmsJSON = %s", realmsJSON)
	}
	au := GetAutopsyJSON("1")
	if !strings.Contains(au, `"markdown":"## Summary\nRounding bug.","model":"claude-opus-5-5","promptVersion":"medic-v1"`) ||
		!strings.Contains(au, `"addenda":[{"height":`) {
		t.Fatalf("GetAutopsyJSON = %s", au)
	}
}

func TestRender(cur realm, t *testing.T) {
	home := Render("")
	for _, want := range []string{"# Antibody registry", "| 3 |", "Latest trips", "vault-solvency", "[#1]("} {
		if !strings.Contains(home, want) {
			t.Fatalf("home lacks %q:\n%s", want, home)
		}
	}
	if !strings.Contains(Render("realms"), "TEST ONLY lab") || !strings.Contains(Render("antibodies"), "sandbox, expires") {
		t.Fatal("realms/antibodies pages incomplete")
	}
	au := Render("autopsy/1")
	if !strings.Contains(au, "AI-generated; verify before acting") || !strings.Contains(au, "Addendum") {
		t.Fatalf("autopsy page: %s", au)
	}
	if !strings.Contains(Render("realm/"+vaultA), "| 1 | `vault-solvency` | 10 |") {
		t.Fatalf("realm page: %s", Render("realm/"+vaultA))
	}
	if !strings.Contains(Render("nope"), "Not found") {
		t.Fatal("unknown path")
	}
	if cell("a|b`c\nd") != "a/b'c d" {
		t.Fatal("cell must neutralise table and code breakers")
	}
}

// T-22: the same exploit redeployed at a new path is blocked through a
// source-hash variant before it attacks (FR-R-16, TH-04).
func TestT22_SourceHashVariant(cur realm, t *testing.T) {
	exploit2 := "gno.land/r/g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f/exploitcopy"
	deployer := address("g1ck0kg3qr5ljfzy6nn4g50xye8umeqgqteeexcv")
	if FindBySourceHash("ast:abc") != "1" {
		t.Fatal("antibody 1 carries ast:abc")
	}
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "reporter only", func() { PublishVariant(cross(cur), "1", deployer, exploit2, "ast:abc") })
	testing.SetRealm(testing.NewUserRealm(watcher))
	aborts(t, "does not match", func() { PublishVariant(cross(cur), "1", deployer, exploit2, "ast:other") })
	aborts(t, "unknown antibody", func() { PublishVariant(cross(cur), "999", deployer, exploit2, "ast:abc") })
	aborts(t, "not active", func() { PublishVariant(cross(cur), "3", deployer, exploit2, "") }) // retired in T-16

	if ok, _ := IsBlocked(teamB, exploit2, 1); ok {
		t.Fatal("copy blocked before the variant exists")
	}
	id := PublishVariant(cross(cur), "1", deployer, exploit2, "ast:abc")
	if PublishVariant(cross(cur), "1", deployer, exploit2, "ast:abc") != id {
		t.Fatal("variant must be idempotent per (parent, path)")
	}
	a := getAntibody(id)
	if a.ParentID != "1" || a.Victim != vaultA || a.RuleID != "vault-solvency" || a.Severity != 3 || a.TxHash != "tx1" {
		t.Fatalf("variant must inherit from its parent: %+v", a)
	}
	if ok, got := IsBlocked(teamB, exploit2, 1); !ok || got != id {
		t.Fatal("any signer calling through the copy must be blocked")
	}
	if ids := idsFor(byAddr, deployer.String()); len(ids) == 0 || ids[len(ids)-1] != id {
		t.Fatal("the copy's deployer must be indexed") // also hit by T-15's antibody 2
	}
	if FindBySourceHash("ast:abc") != "1" {
		t.Fatal("FindBySourceHash returns the oldest live antibody")
	}
	if j := SourceHashesJSON(); !strings.Contains(j, `{"hash":"ast:abc","antibodyID":"1"}`) {
		t.Fatalf("SourceHashesJSON = %s", j)
	}
	if !strings.HasSuffix(GetAntibodyJSON(id), `"parentID":"1"}}`) {
		t.Fatal("variant JSON lacks parentID")
	}
}

// FR-R-04: a realm owner may restrict which registry reporters write about
// their realm.
func TestPerRealmReporters(cur realm, t *testing.T) {
	second := address("g1znn4mm7wmrcl8t34aer8rw2f5zge5ykxlqd4q0")
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	AddReporter(cross(cur), second)

	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "realm owner or admin", func() { TrustReporter(cross(cur), vaultB, watcher) })
	testing.SetRealm(testing.NewUserRealm(teamB))
	aborts(t, "not a registry reporter", func() { TrustReporter(cross(cur), vaultB, stranger) })
	TrustReporter(cross(cur), vaultB, watcher)
	TrustReporter(cross(cur), vaultB, watcher) // no duplicate
	if r := mustRealm(vaultB); len(r.Reporters) != 1 {
		t.Fatalf("reporters = %v", r.Reporters)
	}
	if !strings.Contains(RealmsJSON(), `"reporters":["`+watcher.String()+`"]`) {
		t.Fatal("RealmsJSON lacks reporters")
	}

	testing.SetRealm(testing.NewUserRealm(second))
	aborts(t, "not trusted by", func() { Publish(cross(cur), stranger, "", "", vaultB, "lend-solvency", 2, "tx-r4") })
	aborts(t, "not trusted by", func() { LogTrip(cross(cur), vaultB, "lend-solvency", "tx-r4", 20) })
	aborts(t, "not trusted by", func() { CountBlocked(cross(cur), vaultB, 1) })
	aborts(t, "not trusted by", func() { MarkActive(cross(cur), vaultB) })
	Publish(cross(cur), stranger, "", "", vaultA, "vault-solvency", 2, "tx-r4a") // vaultA trusts everyone

	testing.SetRealm(testing.NewUserRealm(watcher))
	Publish(cross(cur), stranger, "", "", vaultB, "lend-solvency", 2, "tx-r4b")

	testing.SetRealm(testing.NewUserRealm(teamB))
	UntrustReporter(cross(cur), vaultB, watcher)
	testing.SetRealm(testing.NewUserRealm(second))
	CountBlocked(cross(cur), vaultB, 1) // empty list trusts every reporter again
}

func TestAdminTransfer(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(stranger))
	aborts(t, "admin only", func() { TransferAdmin(cross(cur), stranger) })
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	aborts(t, "http", func() { SetMissionControlURL(cross(cur), "javascript:alert(1)") })
	SetMissionControlURL(cross(cur), "https://antibody.example")
	TransferAdmin(cross(cur), teamB)
	if Admin() != teamB {
		t.Fatal("admin not transferred")
	}
	testing.SetRealm(testing.NewUserRealm(adminAddr))
	aborts(t, "admin only", func() { SetLabMaxExpiry(cross(cur), 10) })
}
