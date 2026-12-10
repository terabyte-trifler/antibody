package detect

import "testing"

// Real gnodev v1.8.1 DeliverTx logs (trimmed).
const viaRealm = `--= Error =--
Data: errors.FmtError{format:"ANTIBODY:INVARIANT:within-capacity:post-call check failed", args:[]interface {}(nil)}
Msg Traces:
    0  gno/tm2/pkg/errors/errors.go:103 - VM panic: ANTIBODY:INVARIANT:within-capacity:post-call check failed
Stacktrace:
panic: ANTIBODY:INVARIANT:within-capacity:post-call check failed
reject at gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody/guard.gno:134
(*gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody.Shield).rejectSignal at gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody/guard.gno:129
(*gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody.Shield).Guard at gno.land/p/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/antibody/guard.gno:72
Do at gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/abtestvault/vault.gno:31
Run at gno.land/r/g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f/abtestexploitcopy/copy.gno:10


Stack Trace:
    0  gno/tm2/pkg/errors/errors.go:88
`

const direct = `--= Error =--
Data: errors.FmtError{format:"ANTIBODY:BLOCKED:9:caller g10r8c matched registry antibody", args:[]interface {}(nil)}
Msg Traces:
    0  gno/tm2/pkg/errors/errors.go:103 - VM panic: ANTIBODY:BLOCKED:9:caller g10r8c matched registry antibody
Stacktrace:
panic: ANTIBODY:BLOCKED:9:caller g10r8c matched registry antibody
reject at gno.land/p/g1x/antibody/guard.gno:134
(*gno.land/p/g1x/antibody.Shield).checkBlocked at gno.land/p/g1x/antibody/guard.gno:107
(*gno.land/p/g1x/antibody.Shield).Guard at gno.land/p/g1x/antibody/guard.gno:54
Do at gno.land/r/g1x/abtestvault/vault.gno:31
`

func TestParseViaRealm(t *testing.T) {
	s, ok := Parse(viaRealm)
	if !ok {
		t.Fatal("no signal")
	}
	want := Signal{Code: Invariant, Rule: "within-capacity", Detail: "post-call check failed",
		Victim:     "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/abtestvault",
		CallerPath: "gno.land/r/g1kcdd3n0d472g2p5l8svyg9t0wq6h5857nq992f/abtestexploitcopy"}
	if s != want {
		t.Fatalf("got %+v\nwant %+v", s, want)
	}
	if !s.IsAttack() || s.Reason() != "ANTIBODY:INVARIANT:within-capacity:post-call check failed" {
		t.Fatal("attack/reason wrong")
	}
}

func TestParseDirectBlocked(t *testing.T) {
	s, ok := Parse(direct)
	if !ok || s.Code != Blocked || s.Rule != "9" || s.Victim != "gno.land/r/g1x/abtestvault" || s.CallerPath != "" || s.IsAttack() {
		t.Fatalf("got %+v", s)
	}
}

func TestParseRateDetailWithColons(t *testing.T) {
	s, ok := Parse("VM panic: ANTIBODY:RATE:moves-5blk:used=28 limit=20 window=5\n")
	if !ok || s.Code != Rate || s.Rule != "moves-5blk" || s.Detail != "used=28 limit=20 window=5" || s.Victim != "" {
		t.Fatalf("got %+v", s)
	}
}

func TestParseNoSignal(t *testing.T) {
	for _, l := range []string{"", "out of gas", "panic: antibody: unauthorized", "VM panic: ANTIBODY:BOGUS:x:y"} {
		if _, ok := Parse(l); ok {
			t.Fatalf("false signal from %q", l)
		}
	}
}
