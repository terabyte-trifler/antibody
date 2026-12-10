// Package policy decides what the watcher does with a signal (FR-W-10,
// FR-W-11, FR-W-13, FR-W-24).
package policy

import "github.com/terabyte-trifler/antibody/watcher/internal/detect"

// Rule is a per-realm trip policy: act after K attack signals within W
// blocks. K=1 is "trip on first signal" (the demo default).
type Rule struct {
	K int   `yaml:"k"`
	W int64 `yaml:"w"`
}

// Decision is what to do with one signal.
type Decision struct {
	Count   bool   // PAUSED/BLOCKED: add to the realm's blocked counter only
	Trip    bool   // trip the victim + log the trip
	Publish bool   // publish an antibody against the caller
	Why     string // human-readable reason, for the decision log
}

// Engine keeps signal history per realm. Not safe for concurrent use.
type Engine struct {
	def       Rule
	perRealm  map[string]Rule
	allow     map[string]bool
	history   map[string][]int64 // victim -> heights of recent attack signals
	tripped   map[string]int64   // victim -> height of the trip this run (dedupe within a block)
	published map[string]int64   // fingerprint -> height published (dedupe within a block only)
}

// New builds an engine. allow lists addresses never published against.
func New(def Rule, perRealm map[string]Rule, allow []string) *Engine {
	if def.K < 1 {
		def.K = 1
	}
	e := &Engine{def: def, perRealm: perRealm, allow: map[string]bool{}, history: map[string][]int64{},
		tripped: map[string]int64{}, published: map[string]int64{}}
	for _, a := range allow {
		e.allow[a] = true
	}
	return e
}

func (e *Engine) rule(victim string) Rule {
	if r, ok := e.perRealm[victim]; ok && r.K >= 1 {
		return r
	}
	return e.def
}

// Decide applies the policy to a signal from signer at height h.
func (e *Engine) Decide(s detect.Signal, signer string, h int64) Decision {
	if !s.IsAttack() {
		return Decision{Count: true, Why: s.Code + " counted, not re-reported"}
	}
	r := e.rule(s.Victim)
	hs := append(e.history[s.Victim], h)
	if r.W > 0 { // keep only signals inside the window
		kept := hs[:0]
		for _, x := range hs {
			if h-x < r.W {
				kept = append(kept, x)
			}
		}
		hs = kept
	}
	e.history[s.Victim] = hs
	if len(hs) < r.K {
		return Decision{Why: "below threshold"}
	}
	d := Decision{Why: "attack signal"}
	if th, ok := e.tripped[s.Victim]; !ok || th != h {
		d.Trip = true
	} else {
		d.Why = "victim already tripped this block"
	}
	fp := signer + "|" + s.CallerPath + "|" + s.Victim + "|" + s.Rule
	switch {
	case e.allow[signer]:
		d.Why += "; signer allowlisted, no antibody"
	case e.published[fp] == h:
		// Only within one block: across blocks the registry's own
		// idempotency decides, so a retired antibody can be re-raised.
		d.Why += "; antibody already published this block"
	default:
		d.Publish = true
	}
	return d
}

// MarkTripped records a trip so a second signal in the same block does not
// re-trip; MarkPublished does the same for a fingerprint.
func (e *Engine) MarkTripped(victim string, h int64) { e.tripped[victim] = h }

// MarkPublished records that the fingerprint was published at height h.
func (e *Engine) MarkPublished(signer, callerPath, victim, rule string, h int64) {
	e.published[signer+"|"+callerPath+"|"+victim+"|"+rule] = h
}

// ForgetVictim clears trip state for a victim after a lab reset, so the
// next lab attack trips again.
func (e *Engine) ForgetVictim(victim string) {
	delete(e.tripped, victim)
	delete(e.history, victim)
}
