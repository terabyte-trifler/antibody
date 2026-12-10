package srchash

import "testing"

const orig = `// Package exploit drains the vault.
package exploit

import "gno.land/r/g1abc/vault"

const drain = 150

// Drain pushes past capacity.
func Drain(cur realm) {
	vault.Do(cross(cur), drain)
}
`

// Renamed package, alias, identifiers, literal, comments, whitespace, file name.
const renamed = `package copycat

import v "gno.land/r/g1abc/vault"

const   amount = 151
func Run(cur realm) { v.Do(cross(cur), amount) }
`

const otherCall = `package copycat

import v "gno.land/r/g1abc/vault"

const amount = 151
func Run(cur realm) { v.Reset(cross(cur), amount) }
`

const otherTarget = `package copycat

import v "gno.land/r/g1xyz/vault"

const amount = 151
func Run(cur realm) { v.Do(cross(cur), amount) }
`

const extraStmt = `package copycat

import v "gno.land/r/g1abc/vault"

const amount = 151
func Run(cur realm) { v.Do(cross(cur), amount); v.Do(cross(cur), amount) }
`

func mustHash(t *testing.T, files map[string]string) string {
	t.Helper()
	h, err := Hash(files)
	if err != nil {
		t.Fatal(err)
	}
	return h
}

func TestRenamesHashEqual(t *testing.T) {
	a := mustHash(t, map[string]string{"exploit.gno": orig, "exploit_test.gno": "package exploit\nfunc X() {}", "gnomod.toml": "x"})
	b := mustHash(t, map[string]string{"copy.gno": renamed})
	if a != b {
		t.Fatalf("renamed copy must hash equal:\n%s\n%s", a, b)
	}
	if len(a) != len(Version)+1+64 {
		t.Fatalf("hash format: %s", a)
	}
}

func TestStructureChangesHashDiffer(t *testing.T) {
	base := mustHash(t, map[string]string{"a.gno": renamed})
	for name, src := range map[string]string{"other call": otherCall, "other target": otherTarget, "extra stmt": extraStmt} {
		if mustHash(t, map[string]string{"a.gno": src}) == base {
			t.Errorf("%s must hash differently", name)
		}
	}
}

func TestFileOrderAndNamesIgnored(t *testing.T) {
	f1 := "package p\nfunc A() int { return 1 }\n"
	f2 := "package p\nfunc B(x int) int { return x }\n"
	if mustHash(t, map[string]string{"a.gno": f1, "b.gno": f2}) != mustHash(t, map[string]string{"z.gno": f2, "y.gno": f1}) {
		t.Fatal("file names and order must not matter")
	}
}

func TestErrors(t *testing.T) {
	if _, err := Hash(map[string]string{"README.md": "x"}); err == nil {
		t.Fatal("no source must error")
	}
	if _, err := Hash(map[string]string{"a.gno": "package p\nimport \"x"}); err == nil {
		t.Fatal("bad source must error")
	}
}
