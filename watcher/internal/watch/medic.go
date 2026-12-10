package watch

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strings"
	"time"

	"github.com/terabyte-trifler/antibody/watcher/internal/chain"
	"github.com/terabyte-trifler/antibody/watcher/internal/feed"
	"github.com/terabyte-trifler/antibody/watcher/internal/medic"
	"github.com/terabyte-trifler/antibody/watcher/srchash"
)

// MedicWorker returns the configured autopsy worker, or nil when disabled.
// It shares the reporter key; chain.Signer serialises the two users.
func (w *Watcher) MedicWorker() *medic.Worker {
	m := w.cfg.Medic
	if !m.Enabled {
		return nil
	}
	timeout := time.Duration(m.TimeoutS) * time.Second
	var an medic.Analyzer
	if m.Model != "" {
		an = medic.NewClaude(m.Model, m.Effort, timeout)
	}
	w.log.Info("medic", "model", orRuleBased(m.Model), "timeoutS", m.TimeoutS)
	return &medic.Worker{
		Dir:      filepath.Join(w.cfg.StateDir, "medic"),
		Source:   chainSource{rpc: w.cfg.RPC, c: w.chain},
		Analyzer: an,
		Attacher: attacher{s: w.reporter, registry: w.cfg.Registry},
		Links:    medic.Links{Gnoweb: m.Gnoweb, ExplorerTx: m.ExplorerTx, Web: m.Web, Registry: w.cfg.Registry},
		Emit:     func(e feed.Event) { w.hub.Emit(e) },
		Log:      w.log,
		Timeout:  timeout,
	}
}

func orRuleBased(m string) string {
	if m == "" {
		return medic.FallbackModel
	}
	return m
}

type chainSource struct {
	rpc string
	c   *chain.Client
}

func (s chainSource) Fetch(ctx context.Context, pkg string) (map[string]string, error) {
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	return srchash.Fetch(ctx, s.rpc, pkg)
}

func (s chainSource) StatusJSON(pkg string) (string, error) { return s.c.String(pkg, "StatusJSON()") }

type attacher struct {
	s        *chain.Signer
	registry string
}

func (a attacher) Attach(id, md, model, pv string) (medic.Attached, error) {
	r, err := a.s.Call(a.registry, "AttachAutopsy", id, md, model, pv)
	if err != nil {
		if strings.Contains(err.Error(), "autopsy already attached") {
			return medic.Attached{}, medic.ErrAlreadyAttached
		}
		if errors.Is(err, chain.ErrDeliver) {
			return medic.Attached{}, fmt.Errorf("%w: %v", medic.ErrPermanent, err)
		}
		return medic.Attached{}, err
	}
	return medic.Attached{AutopsyID: r.Return, TxHash: r.Hash, Height: r.Height}, nil
}
