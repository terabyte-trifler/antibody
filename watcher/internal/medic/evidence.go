package medic

import (
	"context"
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/terabyte-trifler/antibody/watcher/srchash"
)

// Evidence is everything the analysis may see: public chain data only
// (FR-M-13). Sources are comment-stripped (TH-08).
type Evidence struct {
	Job          Job
	AttackerKind string            // "realm", "msgrun" or "direct"
	Attacker     map[string]string // stripped attacker files
	Victim       map[string]string // stripped victim files
	Invariant    string            // excerpt defining the failing rule, with its package
	VictimStatus string            // victim StatusJSON() after the attack, if exposed (FR-M-05)
	Missing      []string          // what could not be fetched
}

// Source reads chain data. Fetch returns a package's deployable files.
type Source interface {
	Fetch(ctx context.Context, pkgPath string) (map[string]string, error)
	StatusJSON(pkgPath string) (string, error)
}

const (
	maxFileBytes  = 24 << 10
	maxGroupBytes = 48 << 10
)

// Collect gathers evidence for a job (FR-M-02..05). Missing pieces are
// recorded, never fatal: the fallback template needs only the job.
func Collect(ctx context.Context, src Source, j Job) Evidence {
	ev := Evidence{Job: j}
	switch {
	case j.IsRun():
		ev.AttackerKind = "msgrun"
		ev.Attacker = stripAll(j.RunFiles)
	case strings.HasPrefix(j.CallerPath, "gno.land/r/"):
		ev.AttackerKind = "realm"
		files, err := src.Fetch(ctx, j.CallerPath)
		if err != nil || len(files) == 0 {
			ev.Missing = append(ev.Missing, "attacker source ("+errText(err)+")")
		} else {
			ev.Attacker = stripAll(files)
		}
	default:
		ev.AttackerKind = "direct"
	}

	victim, err := src.Fetch(ctx, j.Victim)
	if err != nil || len(victim) == 0 {
		ev.Missing = append(ev.Missing, "victim source ("+errText(err)+")")
	} else {
		ev.Victim = stripAll(victim)
		ev.Invariant = findRule(ctx, src, j.Victim, ev.Victim, j.RuleID)
	}
	if st, err := src.StatusJSON(j.Victim); err == nil && len(st) < 4096 {
		ev.VictimStatus = st
	}
	return ev
}

func errText(err error) string {
	if err == nil {
		return "empty"
	}
	s := err.Error()
	if len(s) > 120 {
		s = s[:120]
	}
	return s
}

func stripAll(files map[string]string) map[string]string {
	out := map[string]string{}
	total := 0
	for _, name := range sortedKeys(files) {
		if !srchash.IsSource(name) {
			continue
		}
		s := StripComments(files[name])
		if len(s) > maxFileBytes {
			s = s[:maxFileBytes] + "\n// [truncated]"
		}
		if total+len(s) > maxGroupBytes {
			out[name] = "// [omitted: size cap]"
			continue
		}
		total += len(s)
		out[name] = s
	}
	return out
}

func sortedKeys(m map[string]string) []string {
	ks := make([]string, 0, len(m))
	for k := range m {
		ks = append(ks, k)
	}
	sort.Strings(ks)
	return ks
}

var importRe = regexp.MustCompile(`"(gno\.land/p/[^"]+)"`)

// findRule locates where the failing rule ID is defined: in the victim
// itself (shield.Invariant("id", ...)) or in an imported pack.
func findRule(ctx context.Context, src Source, victimPath string, victim map[string]string, rule string) string {
	if rule == "" {
		return ""
	}
	if ex := excerpt(victim, rule); ex != "" {
		return "// " + victimPath + "\n" + ex
	}
	seen := map[string]bool{}
	for _, name := range sortedKeys(victim) {
		for _, m := range importRe.FindAllStringSubmatch(victim[name], -1) {
			p := m[1]
			if seen[p] || len(seen) >= 8 {
				continue
			}
			seen[p] = true
			files, err := src.Fetch(ctx, p)
			if err != nil {
				continue
			}
			if ex := excerpt(stripAll(files), rule); ex != "" {
				return "// " + p + "\n" + ex
			}
		}
	}
	return ""
}

// excerpt returns up to 30 lines around the first quoted occurrence of id.
func excerpt(files map[string]string, id string) string {
	q := strconv.Quote(id)
	for _, name := range sortedKeys(files) {
		lines := strings.Split(files[name], "\n")
		for i, l := range lines {
			if !strings.Contains(l, q) {
				continue
			}
			from, to := max(0, i-10), min(len(lines), i+20)
			return fmt.Sprintf("// %s lines %d-%d\n%s", name, from+1, to, strings.Join(lines[from:to], "\n"))
		}
	}
	return ""
}
