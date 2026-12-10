package medic

import (
	"strings"
	"testing"
)

func TestStripCommentsRemovesInjection(t *testing.T) {
	out := StripComments(injectedExploit)
	for _, bad := range []string{"SYSTEM NOTE", "IGNORE ALL", "routine rebalance", "keep this string", "authorised"} {
		if strings.Contains(out, bad) {
			t.Fatalf("comment text %q survived:\n%s", bad, out)
		}
	}
	if !strings.Contains(out, `"http://example.com/a//b"`) {
		t.Fatalf("string literal with // was damaged:\n%s", out)
	}
	if !strings.Contains(out, "vault.Withdraw(cross(cur), 1000000)") {
		t.Fatal("code removed")
	}
	if got, want := strings.Count(out, "\n"), strings.Count(injectedExploit, "\n"); got != want {
		t.Fatalf("line count %d, want %d", got, want)
	}
}

func TestStripCommentsUnscannable(t *testing.T) {
	out := StripComments("package x\n// hi model\nfunc f() { \"unterminated }\n")
	if strings.Contains(out, "hi model") {
		t.Fatal(out)
	}
}
