package medic

import "fmt"

// FallbackModel is recorded as the model when the template wrote the report.
const (
	FallbackModel   = "rule-based"
	FallbackVersion = "template-v1"
)

// Fallback builds a report from verified facts only (FR-M-12): no source
// interpretation, so it is always true but never specific.
func Fallback(ev Evidence) Report {
	j := ev.Job
	var r Report
	via := "called " + j.Victim + " directly"
	switch ev.AttackerKind {
	case "realm":
		via = "called " + j.Victim + " through realm " + j.CallerPath
	case "msgrun":
		via = "called " + j.Victim + " from a MsgRun script"
	}
	switch j.Code {
	case "RATE":
		r.Summary = fmt.Sprintf("Address %s %s and exceeded rate meter %q. The guard reverted the transaction and the realm was paused.", j.Signer, via, j.RuleID)
		r.InvariantThatCaughtIt = fmt.Sprintf("Meter %q: the guarded amount moved within its window went over the configured limit (%s).", j.RuleID, j.Detail)
		r.RootCause = "The guarded path allows large amounts to move quickly; without the meter, the same calls would have drained value before anyone could react. Review per-call and per-window limits on that path."
		r.SuggestedFix.Text = "Add explicit per-call limits on the guarded function and keep the meter as a second line of defence."
	default:
		r.Summary = fmt.Sprintf("Address %s %s and the call broke invariant %q. The guard reverted the whole transaction and the realm was paused.", j.Signer, via, j.RuleID)
		r.InvariantThatCaughtIt = fmt.Sprintf("Invariant %q failed its post-call check (%s).", j.RuleID, j.Detail)
		r.RootCause = "The guarded function accepted input that leaves the realm in a state its own invariant forbids. The invariant caught it after the fact; the function itself does not reject it."
		r.SuggestedFix.Text = fmt.Sprintf("Validate inputs in the guarded function so the state %q protects can never be violated by a single call, and keep the invariant as a backstop.", j.RuleID)
	}
	r.AttackSteps = []string{
		"Signer " + j.Signer + " sent the transaction.",
		"It " + via + ".",
		fmt.Sprintf("The guard raised %s:%s and the transaction reverted at height %d.", j.Code, j.RuleID, j.AttackHeight),
	}
	r.WouldHaveLost = "unknown"
	r.Confidence = "low"
	return r
}

func fallbackOutcome(ev Evidence, why string) Outcome {
	return Outcome{Report: Fallback(ev), Model: FallbackModel, PromptVersion: FallbackVersion, Fallback: true, Why: why}
}
