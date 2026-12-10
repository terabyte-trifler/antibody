// Package srchash computes the normalized source-structure hash of a Gno
// package (FR-R-16, FR-M-15): two packages that differ only in identifier
// names, literal values, comments, whitespace, file names or file order hash
// the same. What stays: the token structure, Go keywords, predeclared names
// (cross, realm, panic, int...), imported package paths, and selectors on
// imported packages (so `vault.Do` differs from `vault.Reset`).
package srchash

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"go/parser"
	"go/scanner"
	"go/token"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

// Version prefixes every hash so the scheme can change without collisions.
const Version = "ast1"

// predeclared Go and Gno names kept verbatim.
var predeclared = map[string]bool{}

func init() {
	for _, n := range strings.Fields(`bool byte complex64 complex128 error float32 float64 int int8 int16
		int32 int64 rune string uint uint8 uint16 uint32 uint64 uintptr any comparable
		true false iota nil append cap clear close complex copy delete imag len make max min
		new panic print println real recover
		address realm cross crossing revive bigint gnocoin`) {
		predeclared[n] = true
	}
}

// IsSource reports whether a file name is part of the deployable package
// (no tests, no filetests, no gnomod.toml or docs).
func IsSource(name string) bool {
	return strings.HasSuffix(name, ".gno") && !strings.HasSuffix(name, "_test.gno") &&
		!strings.HasSuffix(name, "_filetest.gno")
}

// Hash returns "ast1:<64 hex>" for the given file name -> content map.
// Non-source files are ignored.
func Hash(files map[string]string) (string, error) {
	var norm []string
	for name, src := range files {
		if !IsSource(name) {
			continue
		}
		n, err := normalize(name, src)
		if err != nil {
			return "", err
		}
		norm = append(norm, n)
	}
	if len(norm) == 0 {
		return "", fmt.Errorf("srchash: no .gno source files")
	}
	sort.Strings(norm) // file names and order do not matter
	sum := sha256.Sum256([]byte(strings.Join(norm, "\x00")))
	return Version + ":" + hex.EncodeToString(sum[:]), nil
}

var versionElem = regexp.MustCompile(`^v[0-9]+$`)

// importNames maps the local name of each import to its path.
func importNames(name, src string) (map[string]string, error) {
	f, err := parser.ParseFile(token.NewFileSet(), name, src, parser.ImportsOnly)
	if err != nil {
		return nil, fmt.Errorf("srchash: %s: %w", name, err)
	}
	m := map[string]string{}
	for _, im := range f.Imports {
		p, _ := strconv.Unquote(im.Path.Value)
		local := ""
		if im.Name != nil {
			local = im.Name.Name
		} else {
			el := strings.Split(p, "/")
			local = el[len(el)-1]
			if versionElem.MatchString(local) && len(el) > 1 {
				local = el[len(el)-2]
			}
		}
		if local != "_" && local != "." {
			m[local] = p
		}
	}
	return m, nil
}

func normalize(name, src string) (string, error) {
	imports, err := importNames(name, src)
	if err != nil {
		return "", err
	}
	fset := token.NewFileSet()
	file := fset.AddFile(name, -1, len(src))
	var s scanner.Scanner
	var scanErr error
	s.Init(file, []byte(src), func(_ token.Position, msg string) { scanErr = fmt.Errorf("srchash: %s: %s", name, msg) }, 0)

	ids := map[string]string{}
	var out []string
	var prev, prev2 token.Token
	var prevLit string
	inImport, importParen := false, false
	for {
		_, tok, lit := s.Scan()
		if tok == token.EOF {
			break
		}
		var t string
		switch {
		case tok == token.IDENT:
			switch {
			case prev == token.PERIOD && prev2 == token.IDENT && imports[prevLit] != "":
				t = lit // selector on an imported package: keep the member name
			case imports[lit] != "" && !inImport:
				t = "pkg(" + imports[lit] + ")"
			case predeclared[lit]:
				t = lit
			case inImport:
				t = "" // import alias: the path carries the meaning
			default:
				if ids[lit] == "" {
					ids[lit] = "id" + strconv.Itoa(len(ids))
				}
				t = ids[lit]
			}
		case tok == token.STRING && inImport:
			t = lit
		case tok.IsLiteral():
			t = tok.String() // INT, FLOAT, IMAG, CHAR, STRING: kind only
		case tok == token.SEMICOLON:
			t = ";" // explicit and automatic semicolons alike
		default:
			t = tok.String()
		}
		// track import declarations
		switch {
		case tok == token.IMPORT:
			inImport = true
		case inImport && tok == token.LPAREN:
			importParen = true
		case inImport && importParen && tok == token.RPAREN:
			inImport, importParen = false, false
		case inImport && !importParen && tok == token.SEMICOLON:
			inImport = false
		}
		// the qualifier ident before a '.' must resolve before rename
		if tok == token.IDENT {
			prevLit = lit
		}
		if t != "" {
			out = append(out, t)
		}
		prev2, prev = prev, tok
	}
	if scanErr != nil {
		return "", scanErr
	}
	// "f() }" and "f()\n}" differ only by an automatic semicolon.
	kept := out[:0]
	for i, t := range out {
		if t == ";" && i+1 < len(out) && (out[i+1] == "}" || out[i+1] == ")") {
			continue
		}
		kept = append(kept, t)
	}
	return strings.Join(kept, " "), nil
}
