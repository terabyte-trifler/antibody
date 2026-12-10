package medic

import (
	"fmt"
	"net/url"
	"strings"
	"unicode"
	"unicode/utf8"
)

// MaxBytes is the registry's autopsy cap (FR-R-21).
const MaxBytes = 8192

// Links builds the public URLs an autopsy points to (FR-M-22).
type Links struct {
	Gnoweb     string // e.g. https://onyx.testnets.gno.land
	ExplorerTx string // template with {hash}, e.g. https://gnoscan.io/...txhash={hash}
	Web        string // Mission Control base URL, optional
	Registry   string // registry pkg path
}

func (l Links) realm(pkg string) string {
	if l.Gnoweb == "" || !strings.HasPrefix(pkg, "gno.land/") {
		return ""
	}
	return strings.TrimRight(l.Gnoweb, "/") + strings.TrimPrefix(pkg, "gno.land")
}

func (l Links) source(pkg string) string {
	if u := l.realm(pkg); u != "" {
		return u + "$source"
	}
	return ""
}

func (l Links) tx(hash string) string {
	if l.ExplorerTx == "" || hash == "" {
		return ""
	}
	return strings.ReplaceAll(l.ExplorerTx, "{hash}", url.QueryEscape(hash))
}

func (l Links) registryPage(sub string) string {
	if u := l.realm(l.Registry); u != "" {
		return u + ":" + sub
	}
	return ""
}

func link(text, href string) string {
	if href == "" || !(strings.HasPrefix(href, "https://") || strings.HasPrefix(href, "http://")) {
		return text
	}
	return "[" + text + "](" + strings.ReplaceAll(strings.ReplaceAll(href, ")", "%29"), " ", "%20") + ")"
}

// prose makes model text inert Markdown: one paragraph, no raw HTML, no
// links or images (model output never carries URLs), no control chars.
func prose(s string) string {
	s = strings.Map(func(r rune) rune {
		switch {
		case r == '\n' || r == '\r' || r == '\t':
			return ' '
		case unicode.IsControl(r) || r == 0x2028 || r == 0x2029 || r == 0x202e || r == 0x202d || r == 0x2066 || r == 0x2067 || r == 0x2068 || r == 0x2069:
			return -1
		}
		return r
	}, s)
	s = strings.NewReplacer("<", "&lt;", ">", "&gt;", "[", "\\[", "]", "\\]").Replace(s)
	return strings.TrimSpace(s)
}

// fence returns a backtick fence longer than any run inside body.
func fence(body string) string {
	longest, run := 0, 0
	for _, c := range body {
		if c == '`' {
			run++
			longest = max(longest, run)
		} else {
			run = 0
		}
	}
	return strings.Repeat("`", max(3, longest+1))
}

func codeBlock(lang, body string) string {
	body = strings.TrimRight(strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && unicode.IsControl(r) {
			return -1
		}
		return r
	}, body), "\n")
	f := fence(body)
	return f + lang + "\n" + body + "\n" + f + "\n"
}

// Render produces the autopsy Markdown (FR-M-20): model analysis first,
// then a separate "Verified on-chain facts" section built only from the job
// (TH-08), always within MaxBytes.
func Render(o Outcome, ev Evidence, l Links) string {
	head := header(o, ev)
	facts := Facts(ev, l)
	budget := MaxBytes - len(head) - len(facts)
	for _, srcCap := range []int{3000, 1500, 600, 0} {
		if body := analysis(o, ev, srcCap); len(body) <= budget {
			return head + body + facts
		}
	}
	return head + truncate(analysis(o, ev, 0), budget) + facts
}

func header(o Outcome, _ Evidence) string {
	var b strings.Builder
	if o.Fallback {
		fmt.Fprintf(&b, "> Rule-based report (%s, %s) built from verified facts only; no model analysis was available.\n\n", o.Model, o.PromptVersion)
	} else {
		fmt.Fprintf(&b, "> AI-generated; verify before acting. Model: `%s`, prompt `%s`. The source it read had comments removed.\n\n", o.Model, o.PromptVersion)
	}
	return b.String()
}

func analysis(o Outcome, ev Evidence, srcCap int) string {
	r := o.Report
	var b strings.Builder
	b.WriteString("## Summary\n\n" + prose(r.Summary) + "\n\n")
	b.WriteString("## Attack steps\n\n")
	for i, s := range r.AttackSteps {
		fmt.Fprintf(&b, "%d. %s\n", i+1, prose(s))
	}
	b.WriteString("\n## Root cause\n\n" + prose(r.RootCause) + "\n\n")
	b.WriteString("## Invariant that caught it\n\n" + prose(r.InvariantThatCaughtIt) + "\n\n")
	b.WriteString("## Would have lost\n\n" + prose(r.WouldHaveLost) + "\n\n")
	b.WriteString("## Suggested fix\n\n" + prose(r.SuggestedFix.Text) + "\n\n")
	if s := strings.TrimSpace(r.SuggestedFix.GnoSnippet); s != "" {
		b.WriteString(codeBlock("go", s) + "\n")
	}
	fmt.Fprintf(&b, "Confidence: **%s**\n\n", prose(r.Confidence))
	if ev.AttackerKind == "msgrun" && srcCap > 0 {
		src := joinFiles(ev.Attacker)
		if len(src) > srcCap {
			src = truncate(src, srcCap)
		}
		b.WriteString("## Attacker source (MsgRun, comments removed)\n\n" + codeBlock("go", src) + "\n")
	}
	return b.String()
}

func joinFiles(files map[string]string) string {
	var parts []string
	for _, name := range sortedKeys(files) {
		parts = append(parts, "// file: "+name+"\n"+strings.TrimSpace(files[name]))
	}
	return strings.Join(parts, "\n\n")
}

// truncate cuts s to at most n bytes on a rune boundary, closing any open
// code fence so the rest of the page still renders.
func truncate(s string, n int) string {
	const tail = "\n[truncated]\n"
	if len(s) <= n {
		return s
	}
	cut := max(0, n-len(tail)-8)
	for cut > 0 && !utf8.RuneStart(s[cut]) {
		cut--
	}
	out := s[:cut]
	if strings.Count(out, "\n```")%2 == 1 || strings.HasPrefix(out, "```") && strings.Count(out, "```")%2 == 1 {
		out += "\n```"
	}
	return out + tail
}

// Facts is the verified section: only job data and links, never model text.
func Facts(ev Evidence, l Links) string {
	j := ev.Job
	var b strings.Builder
	b.WriteString("## Verified on-chain facts\n\n")
	fmt.Fprintf(&b, "- Antibody: %s\n", link("#"+j.AntibodyID, l.registryPage("antibodies")))
	fmt.Fprintf(&b, "- Victim realm: %s\n", link("`"+j.Victim+"`", l.realm(j.Victim)))
	fmt.Fprintf(&b, "- Guard signal: `%s:%s`\n", j.Code, j.RuleID)
	if j.Detail != "" {
		fmt.Fprintf(&b, "- Detail: `%s`\n", strings.ReplaceAll(j.Detail, "`", "'"))
	}
	fmt.Fprintf(&b, "- Attacker address: `%s`\n", j.Signer)
	switch ev.AttackerKind {
	case "realm":
		fmt.Fprintf(&b, "- Attacker realm: %s (%s)\n", "`"+j.CallerPath+"`", link("source", l.source(j.CallerPath)))
	case "msgrun":
		b.WriteString("- Attack path: MsgRun script (source above)\n")
	default:
		b.WriteString("- Attack path: direct call from the signer\n")
	}
	if j.SourceHash != "" {
		fmt.Fprintf(&b, "- Source hash: `%s`\n", j.SourceHash)
	}
	fmt.Fprintf(&b, "- Attack tx: %s at height %d, reverted\n", link("`"+j.AttackTx+"`", l.tx(j.AttackTx)), j.AttackHeight)
	if l.Web != "" {
		fmt.Fprintf(&b, "- Mission Control: %s\n", link("realm page", strings.TrimRight(l.Web, "/")+"/realms/"+j.Victim))
	}
	return b.String()
}

// RenderRepeat is the FR-M-17 lab shortcut: same source as an earlier
// attack, so point to that autopsy instead of analysing again.
func RenderRepeat(ev Evidence, firstAutopsyID string, l Links) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Repeat of %s: the attacker code has the same source hash as an earlier lab attack, so its analysis applies unchanged.\n\n",
		link("autopsy #"+firstAutopsyID, l.registryPage("autopsy/"+firstAutopsyID)))
	return b.String() + Facts(ev, l)
}
