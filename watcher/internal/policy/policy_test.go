package policy

import (
	"testing"

	"github.com/terabyte-trifler/antibody/watcher/internal/detect"
)

func sig(code string) detect.Signal {
	return detect.Signal{Code: code, Rule: "r", Victim: "gno.land/r/x/v", CallerPath: "gno.land/r/y/e"}
}

func TestCountsNonAttacks(t *testing.T) {
	e := New(Rule{K: 1}, nil, nil)
	for _, c := range []string{detect.Paused, detect.Blocked} {
		if d := e.Decide(sig(c), "g1a", 10); !d.Count || d.Trip || d.Publish {
			t.Fatalf("%s: %+v", c, d)
		}
	}
}

// T-32 shape: duplicate signals give exactly one trip and one antibody.
func TestFirstSignalAndDedupe(t *testing.T) {
	e := New(Rule{K: 1}, nil, nil)
	d := e.Decide(sig(detect.Invariant), "g1a", 10)
	if !d.Trip || !d.Publish {
		t.Fatalf("%+v", d)
	}
	e.MarkTripped("gno.land/r/x/v", 10)
	e.MarkPublished("g1a", "gno.land/r/y/e", "gno.land/r/x/v", "r", 10)
	if d := e.Decide(sig(detect.Invariant), "g1a", 10); d.Trip || d.Publish {
		t.Fatalf("duplicate acted: %+v", d)
	}
	if d := e.Decide(sig(detect.Rate), "g1b", 10); d.Trip || !d.Publish {
		t.Fatalf("second attacker same block: %+v", d)
	}
}

func TestKWithinW(t *testing.T) {
	v := "gno.land/r/x/v"
	e := New(Rule{K: 1}, map[string]Rule{v: {K: 3, W: 5}}, nil)
	if d := e.Decide(sig(detect.Rate), "g1a", 1); d.Trip {
		t.Fatal("1/3")
	}
	if d := e.Decide(sig(detect.Rate), "g1a", 2); d.Trip {
		t.Fatal("2/3")
	}
	if d := e.Decide(sig(detect.Rate), "g1a", 9); d.Trip { // first two fell out of the window
		t.Fatal("window not applied")
	}
	e.Decide(sig(detect.Rate), "g1a", 10)
	if d := e.Decide(sig(detect.Rate), "g1a", 11); !d.Trip {
		t.Fatal("3 within 5 must trip")
	}
}

// FR-W-13: allowlisted signers trip the realm but never get an antibody.
func TestAllowlist(t *testing.T) {
	e := New(Rule{K: 1}, nil, []string{"g1owner"})
	if d := e.Decide(sig(detect.Invariant), "g1owner", 5); !d.Trip || d.Publish {
		t.Fatalf("%+v", d)
	}
}

// A later attack by the same fingerprint is published again: the antibody
// may have been retired meanwhile, and Publish is idempotent on-chain.
func TestRepublishAcrossBlocks(t *testing.T) {
	e := New(Rule{K: 1}, nil, nil)
	e.Decide(sig(detect.Invariant), "g1a", 10)
	e.MarkTripped("gno.land/r/x/v", 10)
	e.MarkPublished("g1a", "gno.land/r/y/e", "gno.land/r/x/v", "r", 10)
	if d := e.Decide(sig(detect.Invariant), "g1a", 30); !d.Trip || !d.Publish {
		t.Fatalf("later block must act again: %+v", d)
	}
}
