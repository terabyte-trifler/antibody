// Package detect turns a failed transaction's log into an Antibody signal
// (FR-W-03, FR-W-04). The guard panics with
// "ANTIBODY:<CODE>:<rule>:<detail>" (FR-G-11), and the node's log carries
// the Gno stack trace, from which the victim (the frame that called
// Shield.Guard) and the calling realm (the next frame up) are read.
package detect

import (
	"regexp"
	"strings"
)

// Codes (FR-G-11).
const (
	Paused    = "PAUSED"
	Blocked   = "BLOCKED"
	Invariant = "INVARIANT"
	Rate      = "RATE"
)

// Signal is one guard rejection.
type Signal struct {
	Code       string // PAUSED | BLOCKED | INVARIANT | RATE
	Rule       string // invariant / meter / breaker / antibody id
	Detail     string
	Victim     string // realm whose Guard rejected, "" if no stack trace
	CallerPath string // code realm that called the victim, "" for a direct user call
}

// IsAttack reports whether the code is an attack signal (FR-W-10).
func (s Signal) IsAttack() bool { return s.Code == Invariant || s.Code == Rate }

// Reason is the string passed to Shield.Trip.
func (s Signal) Reason() string {
	r := "ANTIBODY:" + s.Code + ":" + s.Rule + ":" + s.Detail
	if len(r) > 200 {
		r = r[:200]
	}
	return r
}

var (
	// Prefer the "VM panic:" line (whole message); fall back to any occurrence.
	panicLine = regexp.MustCompile(`(?m)VM panic: (ANTIBODY:[^\n]*)$`)
	anyMsg    = regexp.MustCompile(`ANTIBODY:(?:PAUSED|BLOCKED|INVARIANT|RATE):[^"\n]*`)
	msgParts  = regexp.MustCompile(`^ANTIBODY:(PAUSED|BLOCKED|INVARIANT|RATE):([^:]*):(.*)$`)
	frame     = regexp.MustCompile(`(?m)^(\S.*?) at (gno\.land/[^\s:]+)/[^/\s]+\.gno:\d+$`)
)

// Parse extracts a signal from a DeliverTx log. ok is false when the log
// holds no Antibody rejection.
func Parse(log string) (Signal, bool) {
	var msg string
	if m := panicLine.FindStringSubmatch(log); m != nil {
		msg = strings.TrimSpace(m[1])
	} else if m := anyMsg.FindString(log); m != "" {
		msg = strings.TrimSpace(m)
	} else {
		return Signal{}, false
	}
	p := msgParts.FindStringSubmatch(msg)
	if p == nil {
		return Signal{}, false
	}
	s := Signal{Code: p[1], Rule: p[2], Detail: p[3]}

	frames := frame.FindAllStringSubmatch(log, -1)
	for i, f := range frames {
		if !strings.HasSuffix(f[1], ").Guard") || i+1 >= len(frames) {
			continue
		}
		s.Victim = frames[i+1][2]
		for _, up := range frames[i+2:] {
			if up[2] != s.Victim {
				s.CallerPath = up[2]
				break
			}
		}
		break
	}
	return s, true
}
