package medic

import (
	"go/scanner"
	"go/token"
	"strings"
)

// StripComments removes every // and /* */ comment from Gno source, keeping
// newlines so line numbers survive (TH-08: comments are the cheapest place
// for an attacker to address the model). Source that does not scan is
// returned with comment-looking lines dropped, never unchanged.
func StripComments(src string) string {
	b := []byte(src)
	fset := token.NewFileSet()
	file := fset.AddFile("x.gno", -1, len(b))
	var s scanner.Scanner
	broken := false
	s.Init(file, b, func(token.Position, string) { broken = true }, scanner.ScanComments)
	type span struct{ from, to int }
	var cuts []span
	for {
		pos, tok, lit := s.Scan()
		if tok == token.EOF {
			break
		}
		if tok == token.COMMENT {
			off := file.Offset(pos)
			cuts = append(cuts, span{off, off + len(lit)})
		}
	}
	if broken {
		return dropCommentLines(src)
	}
	var out strings.Builder
	last := 0
	for _, c := range cuts {
		out.Write(b[last:c.from])
		// keep the newlines a block comment spanned
		out.WriteString(strings.Repeat("\n", strings.Count(string(b[c.from:c.to]), "\n")))
		last = c.to
	}
	out.Write(b[last:])
	return trimTrailingSpace(out.String())
}

func dropCommentLines(src string) string {
	var keep []string
	inBlock := false
	for _, ln := range strings.Split(src, "\n") {
		t := strings.TrimSpace(ln)
		switch {
		case inBlock:
			if strings.Contains(t, "*/") {
				inBlock = false
			}
			keep = append(keep, "")
		case strings.HasPrefix(t, "//"):
			keep = append(keep, "")
		case strings.HasPrefix(t, "/*"):
			inBlock = !strings.Contains(t, "*/")
			keep = append(keep, "")
		default:
			if i := strings.Index(ln, "//"); i >= 0 {
				ln = ln[:i] // may cut a string literal; acceptable for unscannable input
			}
			keep = append(keep, ln)
		}
	}
	return trimTrailingSpace(strings.Join(keep, "\n"))
}

func trimTrailingSpace(s string) string {
	lines := strings.Split(s, "\n")
	for i, l := range lines {
		lines[i] = strings.TrimRight(l, " \t")
	}
	return strings.Join(lines, "\n")
}
