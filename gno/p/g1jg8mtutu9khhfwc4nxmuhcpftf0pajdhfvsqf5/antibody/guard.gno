package antibody

import "strconv"

const (
	resultUnchecked = "unchecked"
	resultPass      = "pass"
	resultFail      = "fail"

	maxIDLen = 48
)

type invariant struct {
	id      string
	check   func() bool
	enabled bool
	last    string
}

// Guard runs fn under the Shield (FR-G-10). Pass 0 and the adopting realm's
// own cur as rlm, so rlm.Previous() is the caller being checked. In order it:
//
//  1. rejects with PAUSED unless the Shield is Active,
//  2. rejects with BLOCKED if the caller matches a subscribed antibody,
//  3. runs fn,
//  4. evaluates every enabled invariant in registration order, rejecting
//     with INVARIANT at the first failure (FR-G-21),
//  5. rejects with RATE if any meter's window sum exceeds its limit
//     (meters are updated by fn through Meter.Add).
//
// A rejection panics, which reverts every state change fn made (SRS C-2).
// Nested guarded calls inside fn skip steps 1, 2, 4 and 5; the outermost
// Guard checks once on exit (FR-G-14).
func (s *Shield) Guard(_ int, rlm realm, fn func()) {
	outer := s.depth == 0
	if outer {
		if s.state != Active {
			reject(CodePaused, "breaker", s.state.String()+": "+s.lastTripReason)
		}
		addr, path := callerOf(0, rlm)
		s.checkBlocked(addr, path)
	}

	s.depth++
	func() {
		defer func() { s.depth-- }()
		fn()
	}()
	if !outer {
		return
	}

	for _, inv := range s.invariants {
		if !inv.enabled {
			continue
		}
		if !inv.check() {
			reject(CodeInvariant, inv.id, "post-call check failed")
		}
		inv.last = resultPass
	}
	for _, m := range s.meters {
		if !m.enabled {
			continue
		}
		if used, over := m.usage(); over {
			reject(CodeRate, m.id, "used="+strconv.FormatInt(used, 10)+" limit="+strconv.FormatInt(m.limit, 10))
		}
	}
}

// callerOf returns the caller's address and, when the caller is a code
// realm, its package path (FR-G-32). Direct user calls and MsgRun scripts
// both resolve to the signing user with an empty path.
func callerOf(_ int, rlm realm) (address, string) {
	prev := rlm.Previous()
	if prev.IsUser() {
		return prev.Address(), ""
	}
	if prev.IsEphemeral() {
		if origin := prev.Previous(); origin != nil {
			return origin.Address(), ""
		}
		return prev.Address(), ""
	}
	return prev.Address(), prev.PkgPath()
}

func (s *Shield) checkBlocked(addr address, path string) {
	for _, sub := range s.subs {
		blocked, id := sub.check(addr, path, sub.minSeverity)
		if blocked && !s.isIgnored(id) {
			reject(CodeBlocked, id, "caller "+addr.String()+" matched registry "+sub.name)
		}
	}
}

// reject panics with the structured message of FR-G-11.
func reject(code, rule, detail string) {
	panic("ANTIBODY:" + code + ":" + rule + ":" + detail)
}

// Invariant registers a post-call check (FR-G-20). ids are unique slugs of
// lowercase letters, digits and dashes. check must be O(1) over maintained
// totals (SRS C-3) and must not mutate state.
func (s *Shield) Invariant(id string, check func() bool) {
	mustSlug(id)
	if check == nil {
		panic("antibody: nil invariant check")
	}
	if s.findInvariant(id) != nil || s.findMeter(id) != nil {
		panic("antibody: duplicate check id " + id)
	}
	s.invariants = append(s.invariants, &invariant{id: id, check: check, enabled: true, last: resultUnchecked})
}

// SetInvariantEnabled disables or re-enables an invariant at runtime
// (FR-G-24). Owner only; the change shows in Status and Render.
func (s *Shield) SetInvariantEnabled(_ int, rlm realm, id string, enabled bool) {
	s.mustOwner(0, rlm)
	inv := s.findInvariant(id)
	if inv == nil {
		panic("antibody: unknown invariant " + id)
	}
	inv.enabled = enabled
}

func (s *Shield) findInvariant(id string) *invariant {
	for _, inv := range s.invariants {
		if inv.id == id {
			return inv
		}
	}
	return nil
}

// Subscribe makes every guarded call consult a threat registry (FR-G-30,
// FR-G-31). name labels the registry in rejections; minSeverity (1-3) is
// passed to check.
func (s *Shield) Subscribe(name string, check BlockCheck, minSeverity int) {
	if check == nil {
		panic("antibody: nil BlockCheck")
	}
	if minSeverity < 1 || minSeverity > 3 {
		panic("antibody: minSeverity must be 1..3")
	}
	mustSlug(name)
	for _, sub := range s.subs {
		if sub.name == name {
			panic("antibody: duplicate subscription " + name)
		}
	}
	s.subs = append(s.subs, &subscription{name: name, check: check, minSeverity: minSeverity})
}

func mustSlug(id string) {
	if id == "" || len(id) > maxIDLen {
		panic("antibody: id must be 1.." + strconv.Itoa(maxIDLen) + " characters")
	}
	for i := 0; i < len(id); i++ {
		c := id[i]
		if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') {
			panic("antibody: id " + strconv.Quote(id) + " must use a-z, 0-9 and -")
		}
	}
}
