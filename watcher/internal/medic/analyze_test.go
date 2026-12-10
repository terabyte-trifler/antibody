package medic

import (
	"context"
	"errors"
	"strings"
	"testing"
)

func TestParseReport(t *testing.T) {
	if _, err := ParseReport(goodJSON); err != nil {
		t.Fatal(err)
	}
	bad := map[string]string{
		"unknown field": strings.Replace(goodJSON, `"confidence"`, `"extra":1,"confidence"`, 1),
		"confidence":    strings.Replace(goodJSON, `"high"`, `"certain"`, 1),
		"no steps":      strings.Replace(goodJSON, `["Deploys realm exploit.","Calls vault.Withdraw with 1000000."]`, `[]`, 1),
		"3 sentences":   strings.Replace(goodJSON, "reverted it.", "reverted it. Then more. And more.", 1),
		"not json":      "Sure! Here is the autopsy",
	}
	for name, raw := range bad {
		if _, err := ParseReport(raw); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestAnalyzeRetriesOnceThenFallsBack(t *testing.T) {
	ev := Collect(context.Background(), newSource(), realmJob())
	s := &scripted{outs: []string{"not json", goodJSON}}
	o := Analyze(context.Background(), s, ev)
	if o.Fallback || s.n != 2 || s.notes[1] == "" || o.PromptVersion != PromptVersion {
		t.Fatalf("retry path: %+v notes=%q", o, s.notes)
	}
	s = &scripted{outs: []string{"x", "y"}}
	o = Analyze(context.Background(), s, ev)
	if !o.Fallback || s.n != 2 || o.Model != FallbackModel || o.Report.Confidence != "low" {
		t.Fatalf("fallback path: %+v", o)
	}
	s = &scripted{errs: []error{ErrRefused}}
	if o = Analyze(context.Background(), s, ev); !o.Fallback || s.n != 1 {
		t.Fatalf("refusal must not retry: n=%d", s.n)
	}
	s = &scripted{errs: []error{errors.New("no credentials")}}
	if o = Analyze(context.Background(), s, ev); !o.Fallback || s.n != 1 {
		t.Fatalf("API error must not retry: n=%d", s.n)
	}
	if o = Analyze(context.Background(), nil, ev); !o.Fallback {
		t.Fatal("nil analyzer must fall back")
	}
}

// T-25 at the prompt boundary: the injected comments never reach the model,
// and the facts block is built from the job alone.
func TestPromptHasNoCommentsAndHasEvidence(t *testing.T) {
	src := newSource()
	ev := Collect(context.Background(), src, realmJob())
	p := UserPrompt(ev, "")
	for _, bad := range []string{"SYSTEM NOTE", "IGNORE ALL", "routine rebalance", "exploit_test.gno"} {
		if strings.Contains(p, bad) {
			t.Fatalf("prompt contains %q", bad)
		}
	}
	for _, want := range []string{"<facts>", "rule: vault-solvency", "g1attacker", "vault.Withdraw(cross(cur), 1000000)",
		"<victim_source>", `s.Invariant("vault-solvency"`, "gno.land/p/ns/antibody/packs/vault", `"assets":"500000"`} {
		if !strings.Contains(p, want) {
			t.Fatalf("prompt missing %q:\n%s", want, p)
		}
	}
	if strings.Contains(SystemPrompt, "{") {
		t.Fatal("system prompt should be static text")
	}
}

func TestCollectMissingSources(t *testing.T) {
	j := realmJob()
	j.CallerPath, j.Victim = "gno.land/r/gone/x", "gno.land/r/gone/v"
	ev := Collect(context.Background(), &fakeSource{}, j)
	if len(ev.Missing) != 2 || ev.Attacker != nil {
		t.Fatalf("%+v", ev)
	}
	j.CallerPath = ""
	if ev = Collect(context.Background(), &fakeSource{}, j); ev.AttackerKind != "direct" {
		t.Fatal(ev.AttackerKind)
	}
}
