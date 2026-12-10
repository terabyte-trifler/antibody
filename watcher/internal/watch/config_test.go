package watch

import (
	"os"
	"path/filepath"
	"testing"
)

func TestEnvOverrides(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "c.yaml")
	os.WriteFile(p, []byte("chain_id: x\nrpc: http://a\nregistry: r\nkey_home: keys\nreporter_key: w\ngas_fee: 1ugnot\nstate_dir: st\n"), 0o600)
	t.Setenv("WATCHER_LISTEN", "0.0.0.0:8787")
	t.Setenv("WATCHER_ORIGINS", "https://a.vercel.app, https://b.example")
	t.Setenv("WATCHER_KEY_HOME", "/keys")
	c, err := LoadConfig(p)
	if err != nil {
		t.Fatal(err)
	}
	if c.Listen != "0.0.0.0:8787" || len(c.Origins) != 2 || c.Origins[1] != "https://b.example" || c.KeyHome != "/keys" {
		t.Fatalf("%+v", c)
	}
	if c.StateDir != filepath.Join(dir, "st") {
		t.Fatalf("relative state dir not resolved: %s", c.StateDir)
	}
}
