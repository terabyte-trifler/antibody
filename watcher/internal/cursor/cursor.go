// Package cursor persists the last fully processed height (FR-W-05).
package cursor

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
)

type state struct {
	ChainID string `json:"chainID"`
	Height  int64  `json:"height"`
}

// Cursor is a height stored in a JSON file, written atomically.
type Cursor struct {
	path    string
	chainID string
}

// New returns a cursor for chainID stored at path.
func New(path, chainID string) *Cursor { return &Cursor{path: path, chainID: chainID} }

// Load returns the saved height, or ok=false when there is none for this
// chain (first run, or the file belongs to another chain).
func (c *Cursor) Load() (h int64, ok bool, err error) {
	b, err := os.ReadFile(c.path)
	if errors.Is(err, fs.ErrNotExist) {
		return 0, false, nil
	}
	if err != nil {
		return 0, false, err
	}
	var s state
	if err := json.Unmarshal(b, &s); err != nil {
		return 0, false, err
	}
	if s.ChainID != c.chainID {
		return 0, false, nil
	}
	return s.Height, true, nil
}

// Save records h as fully processed.
func (c *Cursor) Save(h int64) error {
	if err := os.MkdirAll(filepath.Dir(c.path), 0o700); err != nil {
		return err
	}
	b, _ := json.Marshal(state{ChainID: c.chainID, Height: h})
	tmp := c.path + ".tmp"
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, c.path)
}
