package watch

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"gopkg.in/yaml.v3"

	"github.com/terabyte-trifler/antibody/watcher/internal/policy"
)

// Config is the single YAML file (FR-W-30). It holds key names and where
// to find the password, never keys or passwords themselves.
type Config struct {
	ChainID  string `yaml:"chain_id"`
	RPC      string `yaml:"rpc"`
	Indexer  string `yaml:"indexer"`
	Registry string `yaml:"registry"`

	KeyHome      string `yaml:"key_home"`
	ReporterKey  string `yaml:"reporter_key"` // guardian + registry reporter
	LabKey       string `yaml:"lab_key"`      // owns lab realms only (FR-W-36)
	PasswordFile string `yaml:"password_file"`
	PasswordEnv  string `yaml:"password_env"`
	GasFee       string `yaml:"gas_fee"`
	GasWanted    int64  `yaml:"gas_wanted"`

	StateDir      string   `yaml:"state_dir"`
	Listen        string   `yaml:"listen"`
	Origins       []string `yaml:"origins"`
	PollMS        int      `yaml:"poll_ms"`
	RefreshBlocks int64    `yaml:"refresh_blocks"`
	Start         string   `yaml:"start"` // "latest" (default) or a height, used only without a cursor

	Policy struct {
		Default policy.Rule            `yaml:"default"`
		Realms  map[string]policy.Rule `yaml:"realms"`
	} `yaml:"policy"`
	Allowlist []string `yaml:"allowlist"`
	Lab       struct {
		ResetBlocks int64 `yaml:"reset_blocks"`
	} `yaml:"lab"`
	SourceHash bool  `yaml:"source_hash"` // FR-W-34 addpkg matcher
	Medic      Medic `yaml:"medic"`
}

// Medic configures the in-process autopsy worker (SRS 8). Model "" means
// rule-based reports only; the API key comes from the SDK's credential
// chain (ANTHROPIC_API_KEY or an ant auth profile), never from this file.
type Medic struct {
	Enabled    bool   `yaml:"enabled"`
	Model      string `yaml:"model"`
	Effort     string `yaml:"effort"`
	TimeoutS   int    `yaml:"timeout_s"`
	Gnoweb     string `yaml:"gnoweb"`
	ExplorerTx string `yaml:"explorer_tx"` // URL template with {hash}
	Web        string `yaml:"web"`
}

// LoadConfig reads and validates a config file; relative paths resolve
// against the file's directory.
func LoadConfig(path string) (*Config, error) {
	b, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	c := &Config{GasWanted: 50_000_000, PollMS: 500, RefreshBlocks: 20, StateDir: "state", Listen: "127.0.0.1:8787", Start: "latest"}
	c.Lab.ResetBlocks = 20
	c.Medic.TimeoutS = 45
	c.Policy.Default = policy.Rule{K: 1}
	if err := yaml.Unmarshal(b, c); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	dir := filepath.Dir(path)
	envOverrides(c)
	for _, p := range []*string{&c.KeyHome, &c.PasswordFile, &c.StateDir} {
		if *p != "" && !filepath.IsAbs(*p) {
			*p = filepath.Join(dir, *p)
		}
	}
	var missing []string
	for k, v := range map[string]string{"chain_id": c.ChainID, "rpc": c.RPC, "registry": c.Registry, "key_home": c.KeyHome, "reporter_key": c.ReporterKey, "gas_fee": c.GasFee} {
		if v == "" {
			missing = append(missing, k)
		}
	}
	if len(missing) > 0 {
		return nil, fmt.Errorf("%s: missing %s", path, strings.Join(missing, ", "))
	}
	if c.LabKey != "" && c.LabKey == c.ReporterKey {
		return nil, fmt.Errorf("%s: lab_key must differ from reporter_key (FR-W-36)", path)
	}
	return c, nil
}

// Password returns the keybase password from the env var or file.
func (c *Config) Password() (string, error) {
	if c.PasswordEnv != "" {
		if v := os.Getenv(c.PasswordEnv); v != "" {
			return v, nil
		}
	}
	if c.PasswordFile != "" {
		b, err := os.ReadFile(c.PasswordFile)
		if err != nil {
			return "", err
		}
		return strings.TrimRight(string(b), "\r\n"), nil
	}
	return "", fmt.Errorf("no password: set %s or password_file", c.PasswordEnv)
}

// envOverrides lets a container set host-specific values without editing
// the YAML: WATCHER_LISTEN, WATCHER_ORIGINS (comma-separated),
// WATCHER_KEY_HOME, WATCHER_STATE_DIR, WATCHER_PASSWORD_FILE, WATCHER_RPC.
// Keys and passwords still never live in config or the image.
func envOverrides(c *Config) {
	set := func(dst *string, env string) {
		if v := os.Getenv(env); v != "" {
			*dst = v
		}
	}
	set(&c.Listen, "WATCHER_LISTEN")
	set(&c.KeyHome, "WATCHER_KEY_HOME")
	set(&c.StateDir, "WATCHER_STATE_DIR")
	set(&c.PasswordFile, "WATCHER_PASSWORD_FILE")
	set(&c.RPC, "WATCHER_RPC")
	if v := os.Getenv("WATCHER_ORIGINS"); v != "" {
		c.Origins = nil
		for _, o := range strings.Split(v, ",") {
			if o = strings.TrimSpace(o); o != "" {
				c.Origins = append(c.Origins, o)
			}
		}
	}
}
