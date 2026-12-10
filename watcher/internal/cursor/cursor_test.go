package cursor

import (
	"path/filepath"
	"testing"
)

func TestRoundTripAndChainScope(t *testing.T) {
	p := filepath.Join(t.TempDir(), "state", "cursor.json")
	c := New(p, "dev")
	if _, ok, err := c.Load(); ok || err != nil {
		t.Fatalf("fresh: ok=%v err=%v", ok, err)
	}
	if err := c.Save(42); err != nil {
		t.Fatal(err)
	}
	if h, ok, _ := c.Load(); !ok || h != 42 {
		t.Fatalf("got %d %v", h, ok)
	}
	if _, ok, _ := New(p, "onyx-1").Load(); ok {
		t.Fatal("cursor of another chain must be ignored")
	}
}
