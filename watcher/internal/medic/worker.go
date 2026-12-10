package medic

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/terabyte-trifler/antibody/watcher/internal/feed"
)

// Attached is a landed AttachAutopsy call.
type Attached struct {
	AutopsyID string
	TxHash    string
	Height    int64
}

// Attacher publishes a report on-chain (registry AttachAutopsy).
type Attacher interface {
	Attach(antibodyID, markdown, model, promptVersion string) (Attached, error)
}

// ErrAlreadyAttached means the antibody already has an autopsy: done.
// ErrPermanent wraps a call the chain executed and rejected: not retried.
var (
	ErrAlreadyAttached = errors.New("autopsy already attached")
	ErrPermanent       = errors.New("rejected on-chain")
)

// Worker drains <Dir>/queue. Each job moves queue -> work -> done|failed,
// so a restart resumes jobs that were in flight.
type Worker struct {
	Dir      string // <state_dir>/medic
	Source   Source
	Analyzer Analyzer // nil: rule-based only
	Attacher Attacher
	Links    Links
	Emit     func(feed.Event)
	Log      *slog.Logger
	Timeout  time.Duration // whole analysis budget per job (FR-M-21)
	Poll     time.Duration

	mu     sync.Mutex
	byHash map[string]string // source hash -> first autopsy id (FR-M-17)
}

// Result is written next to the job in done/ or failed/.
type Result struct {
	Job       Job    `json:"job"`
	AutopsyID string `json:"autopsyID,omitempty"`
	TxHash    string `json:"txHash,omitempty"`
	Height    int64  `json:"height,omitempty"`
	Model     string `json:"model,omitempty"`
	Prompt    string `json:"promptVersion,omitempty"`
	Fallback  bool   `json:"fallback,omitempty"`
	Repeat    string `json:"repeatOf,omitempty"`
	Why       string `json:"why,omitempty"`
	Bytes     int    `json:"bytes,omitempty"`
	AnalyzeMS int64  `json:"analyzeMs"`
	TotalMS   int64  `json:"totalMs"`
	Error     string `json:"error,omitempty"`
}

func (w *Worker) sub(name string) string { return filepath.Join(w.Dir, name) }

// Run polls the queue until ctx ends.
func (w *Worker) Run(ctx context.Context) error {
	for _, d := range []string{"queue", "work", "done", "failed"} {
		if err := os.MkdirAll(w.sub(d), 0o700); err != nil {
			return err
		}
	}
	w.loadHashes()
	if w.Poll == 0 {
		w.Poll = 500 * time.Millisecond
	}
	// resume in-flight jobs first
	for _, p := range list(w.sub("work")) {
		w.handle(ctx, p)
	}
	t := time.NewTicker(w.Poll)
	defer t.Stop()
	for {
		for _, p := range list(w.sub("queue")) {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			claimed := filepath.Join(w.sub("work"), filepath.Base(p))
			if err := os.Rename(p, claimed); err != nil {
				continue
			}
			w.handle(ctx, claimed)
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-t.C:
		}
	}
}

func list(dir string) []string {
	m, _ := filepath.Glob(filepath.Join(dir, "*.json"))
	sort.Strings(m)
	return m
}

func (w *Worker) handle(ctx context.Context, path string) {
	b, err := os.ReadFile(path)
	if err != nil {
		return
	}
	var j Job
	if err := json.Unmarshal(b, &j); err != nil || j.AntibodyID == "" {
		w.finish(path, "failed", Result{Error: "bad job file"})
		return
	}
	res := w.Process(ctx, j)
	dest := "done"
	if res.Error != "" {
		dest = "failed"
	}
	w.finish(path, dest, res)
}

func (w *Worker) finish(path, dest string, res Result) {
	out, _ := json.MarshalIndent(res, "", "  ")
	_ = os.WriteFile(filepath.Join(w.sub(dest), filepath.Base(path)), out, 0o600)
	_ = os.Remove(path)
}

// Process runs one job end to end: evidence, analysis, render, attach.
func (w *Worker) Process(ctx context.Context, j Job) Result {
	start := time.Now()
	res := Result{Job: j}
	timeout := w.Timeout
	if timeout == 0 {
		timeout = 45 * time.Second
	}
	actx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	ev := Collect(actx, w.Source, j)
	var md, model, pv string
	if first := w.repeatOf(j); first != "" {
		md, model, pv = RenderRepeat(ev, first, w.Links), FallbackModel, "repeat-v1"
		res.Repeat = first
	} else {
		o := Analyze(actx, w.Analyzer, ev)
		md, model, pv = Render(o, ev, w.Links), o.Model, o.PromptVersion
		res.Fallback, res.Why = o.Fallback, o.Why
	}
	res.AnalyzeMS = time.Since(start).Milliseconds()
	res.Model, res.Prompt, res.Bytes = model, pv, len(md)
	if len(model) > 64 {
		model = model[:64]
	}

	var a Attached
	var err error
	for i := 0; i < 3; i++ {
		if a, err = w.Attacher.Attach(j.AntibodyID, md, model, pv); err == nil || errors.Is(err, ErrAlreadyAttached) || errors.Is(err, ErrPermanent) {
			break
		}
		time.Sleep(time.Duration(500*(1<<i)) * time.Millisecond)
	}
	res.TotalMS = time.Since(start).Milliseconds()
	switch {
	case errors.Is(err, ErrAlreadyAttached):
		res.Why = strings.TrimSpace(res.Why + " (already attached)")
		return res
	case err != nil:
		res.Error = err.Error()
		w.logf("medic attach failed", "antibody", j.AntibodyID, "err", err)
		return res
	}
	res.AutopsyID, res.TxHash, res.Height = a.AutopsyID, a.TxHash, a.Height
	if j.SourceHash != "" && res.Repeat == "" && !res.Fallback {
		w.rememberHash(j.SourceHash, a.AutopsyID)
	}
	if w.Emit != nil {
		w.Emit(feed.Event{Type: feed.AutopsyAttached, Realm: j.Victim, RuleID: j.RuleID, Code: j.Code, Caller: j.Signer,
			CallerPath: j.CallerPath, TxHash: a.TxHash, Height: a.Height, AntibodyID: j.AntibodyID, AutopsyID: a.AutopsyID,
			AttackTx: j.AttackTx, AttackH: j.AttackHeight, Detail: model})
	}
	w.logf("medic attached", "antibody", j.AntibodyID, "autopsy", a.AutopsyID, "model", model,
		"fallback", res.Fallback, "repeatOf", res.Repeat, "bytes", res.Bytes, "analyzeMs", res.AnalyzeMS, "totalMs", res.TotalMS)
	return res
}

func (w *Worker) logf(msg string, kv ...any) {
	if w.Log != nil {
		w.Log.Info(msg, kv...)
	}
}

func (w *Worker) repeatOf(j Job) string {
	if !j.Lab || j.SourceHash == "" {
		return ""
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.byHash[j.SourceHash]
}

func (w *Worker) loadHashes() {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.byHash = map[string]string{}
	if b, err := os.ReadFile(w.sub("byhash.json")); err == nil {
		_ = json.Unmarshal(b, &w.byHash)
	}
}

func (w *Worker) rememberHash(hash, autopsyID string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.byHash == nil {
		w.byHash = map[string]string{}
	}
	if _, ok := w.byHash[hash]; ok {
		return
	}
	w.byHash[hash] = autopsyID
	b, _ := json.MarshalIndent(w.byHash, "", "  ")
	tmp := w.sub("byhash.json.tmp")
	if os.WriteFile(tmp, b, 0o600) == nil {
		_ = os.Rename(tmp, w.sub("byhash.json"))
	}
}
