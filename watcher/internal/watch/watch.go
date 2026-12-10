// Package watch is the watcher's main loop: ingest blocks, detect guard
// rejections, decide, respond (Trip -> LogTrip -> Publish -> queue autopsy),
// count blocked calls, reset lab realms and match redeployed source.
package watch

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	"github.com/gnolang/gno/tm2/pkg/std"

	"github.com/terabyte-trifler/antibody/watcher/internal/chain"
	"github.com/terabyte-trifler/antibody/watcher/internal/cursor"
	"github.com/terabyte-trifler/antibody/watcher/internal/detect"
	"github.com/terabyte-trifler/antibody/watcher/internal/feed"
	"github.com/terabyte-trifler/antibody/watcher/internal/policy"
	"github.com/terabyte-trifler/antibody/watcher/srchash"
)

type realmInfo struct {
	Path   string `json:"path"`
	Lab    bool   `json:"lab"`
	Status string `json:"status"`
}

// Watcher holds the running state.
type Watcher struct {
	cfg      *Config
	chain    *chain.Client
	reporter *chain.Signer
	lab      *chain.Signer // nil when no lab key
	hub      *feed.Hub
	pol      *policy.Engine
	cur      *cursor.Cursor
	log      *slog.Logger

	realms      map[string]realmInfo
	refreshedAt int64
	resets      map[string]int64 // lab realm -> reset height
	Processed   int64            // last fully processed height
}

// New wires a watcher from config.
func New(cfg *Config, hub *feed.Hub, log *slog.Logger) (*Watcher, error) {
	c, err := chain.Dial(cfg.RPC, cfg.ChainID)
	if err != nil {
		return nil, err
	}
	pw, err := cfg.Password()
	if err != nil {
		return nil, err
	}
	rep, err := c.NewSigner(cfg.KeyHome, cfg.ReporterKey, pw, cfg.GasFee, cfg.GasWanted)
	if err != nil {
		return nil, err
	}
	w := &Watcher{cfg: cfg, chain: c, reporter: rep, hub: hub, log: log,
		pol:    policy.New(cfg.Policy.Default, cfg.Policy.Realms, cfg.Allowlist),
		cur:    cursor.New(filepath.Join(cfg.StateDir, "cursor.json"), cfg.ChainID),
		realms: map[string]realmInfo{}, resets: map[string]int64{}}
	if cfg.LabKey != "" {
		if w.lab, err = c.NewSigner(cfg.KeyHome, cfg.LabKey, pw, cfg.GasFee, cfg.GasWanted); err != nil {
			return nil, err
		}
	}
	log.Info("keys loaded", "reporter", rep.Addr, "lab", labAddr(w.lab))
	return w, nil
}

func labAddr(s *chain.Signer) string {
	if s == nil {
		return ""
	}
	return s.Addr
}

// Run processes blocks until ctx ends.
func (w *Watcher) Run(ctx context.Context) error {
	start, ok, err := w.cur.Load()
	if err != nil {
		return err
	}
	if !ok {
		if start, err = w.startHeight(ctx); err != nil {
			return err
		}
	}
	w.Processed = start
	w.log.Info("watching", "chain", w.cfg.ChainID, "from", start+1, "registry", w.cfg.Registry)
	poll := time.Duration(w.cfg.PollMS) * time.Millisecond
	for {
		latest, err := w.chain.Latest(ctx)
		if err != nil {
			w.log.Warn("rpc status", "err", err)
		}
		for h := w.Processed + 1; err == nil && h <= latest; h++ {
			if err := w.processHeight(ctx, h); err != nil {
				w.log.Warn("block", "height", h, "err", err) // retry this height next tick
				break
			}
			w.Processed = h
			if err := w.cur.Save(h); err != nil {
				return err
			}
		}
		select {
		case <-ctx.Done():
			return ctx.Err()
		case <-time.After(poll):
		}
	}
}

func (w *Watcher) startHeight(ctx context.Context) (int64, error) {
	if w.cfg.Start != "" && w.cfg.Start != "latest" {
		h, err := strconv.ParseInt(w.cfg.Start, 10, 64)
		if err != nil {
			return 0, fmt.Errorf("start: %w", err)
		}
		return h - 1, nil
	}
	return w.chain.Latest(ctx)
}

func (w *Watcher) refreshRealms(h int64) error {
	if len(w.realms) > 0 && h-w.refreshedAt < w.cfg.RefreshBlocks {
		return nil
	}
	var rs []realmInfo
	if _, err := w.chain.JSON(w.cfg.Registry, "RealmsJSON()", &rs); err != nil {
		return fmt.Errorf("RealmsJSON: %w", err)
	}
	m := make(map[string]realmInfo, len(rs))
	for _, r := range rs {
		m[r.Path] = r
	}
	w.realms, w.refreshedAt = m, h
	return nil
}

func (w *Watcher) processHeight(ctx context.Context, h int64) error {
	if err := w.refreshRealms(h); err != nil {
		return err
	}
	txs, err := w.chain.Block(ctx, h)
	if err != nil {
		return err
	}
	counts := map[string]int{}
	for _, tx := range txs {
		if tx.OK {
			if w.cfg.SourceHash {
				w.matchAddPkg(tx, h)
			}
			continue
		}
		sig, ok := detect.Parse(tx.Log)
		if !ok {
			continue
		}
		signer, msgRun := signerOf(tx.Msgs)
		if sig.CallerPath == "" || strings.HasPrefix(sig.CallerPath, "gno.land/e/") {
			sig.CallerPath = "" // direct user call or MsgRun: the antibody is by address
		}
		if _, enrolled := w.realms[sig.Victim]; !enrolled {
			w.log.Info("signal for a realm not in the registry; ignored", "victim", sig.Victim, "code", sig.Code, "tx", tx.Hash)
			continue
		}
		d := w.pol.Decide(sig, signer, h)
		if d.Count {
			counts[sig.Victim]++
			continue
		}
		w.hub.Emit(feed.Event{Type: feed.Signal, Realm: sig.Victim, RuleID: sig.Rule, Code: sig.Code, Detail: sig.Detail,
			Caller: signer, CallerPath: sig.CallerPath, TxHash: tx.Hash, Height: h})
		w.respond(sig, d, signer, tx, msgRun, h)
	}
	for victim, n := range counts {
		if _, err := w.retry(w.reporter, w.cfg.Registry, "CountBlocked", victim, strconv.Itoa(n)); err != nil {
			w.log.Warn("CountBlocked", "victim", victim, "err", err)
		}
	}
	w.dueResets(h)
	return nil
}

// signerOf returns the first message's caller and, for MsgRun, its package.
func signerOf(msgs []std.Msg) (string, *std.MemPackage) {
	for _, m := range msgs {
		switch v := m.(type) {
		case vm.MsgCall:
			return v.Caller.String(), nil
		case vm.MsgRun:
			return v.Caller.String(), v.Package
		}
	}
	return "", nil
}

// respond runs FR-W-20 steps 1-3 as separate transactions (FR-W-21),
// pipelined so they can share a block (FR-W-22), then queues the autopsy.
// Calls that did not go through are retried one by one.
func (w *Watcher) respond(sig detect.Signal, d policy.Decision, signer string, tx chain.Tx, run *std.MemPackage, h int64) {
	base := feed.Event{Realm: sig.Victim, RuleID: sig.Rule, Code: sig.Code, Caller: signer, CallerPath: sig.CallerPath, AttackTx: tx.Hash, AttackH: h}
	var specs []chain.Spec
	var kinds []string
	if d.Trip {
		specs = append(specs,
			chain.Spec{Pkg: sig.Victim, Fn: "Trip", Args: []string{sig.Reason()}},
			chain.Spec{Pkg: w.cfg.Registry, Fn: "LogTrip", Args: []string{sig.Victim, sig.Rule, tx.Hash, strconv.FormatInt(h, 10)}})
		kinds = append(kinds, feed.Trip, feed.LogTrip)
		if w.realms[sig.Victim].Lab && w.lab != nil {
			w.resets[sig.Victim] = h + w.cfg.Lab.ResetBlocks
		}
	}
	publish := d.Publish && signer != ""
	hash := ""
	if publish {
		hash = w.sourceHash(sig.CallerPath, run)
		sev := "3"
		if sig.Code == detect.Rate {
			sev = "2"
		}
		specs = append(specs, chain.Spec{Pkg: w.cfg.Registry, Fn: "Publish", Args: []string{signer, sig.CallerPath, hash, sig.Victim, sig.Rule, sev, tx.Hash}})
		kinds = append(kinds, feed.Publish)
	}
	if len(specs) == 0 {
		return
	}
	ctx, cancel := context.WithTimeout(context.Background(), 60*time.Second)
	defer cancel()
	results, errs := w.reporter.Batch(ctx, specs)
	for i, sp := range specs {
		if errs[i] != nil && !errors.Is(errs[i], chain.ErrDeliver) {
			results[i], errs[i] = w.retry(w.reporter, sp.Pkg, sp.Fn, sp.Args...)
		}
		e := base
		if kinds[i] == feed.Publish {
			e.AntibodyID = results[i].Return
		}
		w.emit(e, kinds[i], results[i], errs[i])
		switch {
		case errs[i] != nil:
		case kinds[i] == feed.Trip:
			w.pol.MarkTripped(sig.Victim, h)
		case kinds[i] == feed.Publish:
			w.pol.MarkPublished(signer, sig.CallerPath, sig.Victim, sig.Rule, h)
			if err := w.queueAutopsy(results[i].Return, sig, signer, hash, tx, run, h); err != nil {
				w.log.Warn("autopsy queue", "err", err)
				continue
			}
			e.Type, e.TxHash, e.Height = feed.AutopsyQueued, "", results[i].Height
			w.hub.Emit(e)
		}
	}
}

func (w *Watcher) emit(e feed.Event, typ string, r chain.Result, err error) {
	e.Type, e.TxHash, e.Height = typ, r.Hash, r.Height
	if err != nil {
		e.Error = err.Error()
	}
	w.hub.Emit(e)
}

// sourceHash is FR-R-16/FR-M-15's normalized hash of the attacker's code:
// the calling realm (read back from the chain) or the MsgRun package.
func (w *Watcher) sourceHash(callerPath string, run *std.MemPackage) string {
	var h string
	var err error
	switch {
	case run != nil:
		h, err = srchash.Hash(memFiles(run))
	case strings.HasPrefix(callerPath, "gno.land/r/"):
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		h, err = srchash.HashDeployed(ctx, w.cfg.RPC, callerPath)
	}
	if err != nil {
		w.log.Warn("source hash", "caller", callerPath, "err", err)
		return ""
	}
	return h
}

func memFiles(p *std.MemPackage) map[string]string {
	m := map[string]string{}
	for _, f := range p.Files {
		m[f.Name] = f.Body
	}
	return m
}

// retry sends a call up to 3 times with backoff (FR-W-21). A call that
// lands and fails on-chain is not retried: the chain has decided.
func (w *Watcher) retry(s *chain.Signer, pkg, fn string, args ...string) (chain.Result, error) {
	var r chain.Result
	var err error
	for i := 0; i < 3; i++ {
		if r, err = s.Call(pkg, fn, args...); err == nil || errors.Is(err, chain.ErrDeliver) {
			return r, err
		}
		time.Sleep(time.Duration(500*(1<<i)) * time.Millisecond)
	}
	return r, err
}

// Job is what the Medic reads (FR-W-20 step 4).
type Job struct {
	AntibodyID   string            `json:"antibodyID"`
	Victim       string            `json:"victim"`
	Code         string            `json:"code"`
	RuleID       string            `json:"ruleID"`
	Detail       string            `json:"detail"`
	Signer       string            `json:"signer"`
	CallerPath   string            `json:"callerPath"`
	SourceHash   string            `json:"sourceHash"`
	AttackTx     string            `json:"attackTx"`
	AttackHeight int64             `json:"attackHeight"`
	Lab          bool              `json:"lab"`
	RunFiles     map[string]string `json:"runFiles,omitempty"`
	QueuedAt     string            `json:"queuedAt"`
}

func (w *Watcher) queueAutopsy(id string, sig detect.Signal, signer, hash string, tx chain.Tx, run *std.MemPackage, h int64) error {
	if id == "" {
		return errors.New("publish returned no antibody id")
	}
	j := Job{AntibodyID: id, Victim: sig.Victim, Code: sig.Code, RuleID: sig.Rule, Detail: sig.Detail, Signer: signer,
		CallerPath: sig.CallerPath, SourceHash: hash, AttackTx: tx.Hash, AttackHeight: h, Lab: w.realms[sig.Victim].Lab,
		QueuedAt: time.Now().UTC().Format(time.RFC3339)}
	if run != nil {
		j.RunFiles = memFiles(run)
	}
	dir := filepath.Join(w.cfg.StateDir, "medic", "queue")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return err
	}
	b, _ := json.MarshalIndent(j, "", "  ")
	tmp := filepath.Join(dir, id+".json.tmp")
	if err := os.WriteFile(tmp, b, 0o600); err != nil {
		return err
	}
	return os.Rename(tmp, filepath.Join(dir, id+".json"))
}

// dueResets unpauses lab realms whose reset height has come (FR-W-36).
func (w *Watcher) dueResets(h int64) {
	for victim, due := range w.resets {
		if h < due {
			continue
		}
		delete(w.resets, victim)
		r, err := w.retry(w.lab, victim, "Unpause")
		if err == nil {
			_, err = w.retry(w.reporter, w.cfg.Registry, "MarkActive", victim)
			w.pol.ForgetVictim(victim)
		}
		w.emit(feed.Event{Realm: victim}, feed.LabReset, r, err)
	}
}

// matchAddPkg is FR-W-34: a new realm whose source hash equals a live
// antibody's gets a linked variant antibody before it can attack.
func (w *Watcher) matchAddPkg(tx chain.Tx, h int64) {
	for _, m := range tx.Msgs {
		ap, ok := m.(vm.MsgAddPackage)
		if !ok || ap.Package == nil || !strings.HasPrefix(ap.Package.Path, "gno.land/r/") {
			continue
		}
		hash, err := srchash.Hash(memFiles(ap.Package))
		if err != nil {
			continue
		}
		parent, err := w.chain.String(w.cfg.Registry, fmt.Sprintf("FindBySourceHash(%q)", hash))
		if err != nil || parent == "" {
			continue
		}
		r, err := w.retry(w.reporter, w.cfg.Registry, "PublishVariant", parent, ap.Creator.String(), ap.Package.Path, hash)
		w.emit(feed.Event{Realm: ap.Package.Path, RuleID: "source-hash", Caller: ap.Creator.String(), CallerPath: ap.Package.Path,
			AntibodyID: r.Return, Detail: "copy of antibody #" + parent, AttackH: h}, feed.Publish, r, err)
	}
}
