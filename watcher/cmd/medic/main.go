// Command medic renders one autopsy from a queued job without attaching it,
// for checking prompts and output (T-24, T-25) before they go on-chain.
//
//	medic -config config/gnodev.yaml -job state/gnodev/medic/done/7.json [-rule-based] [-prompt]
package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"time"

	"github.com/terabyte-trifler/antibody/watcher/internal/chain"
	"github.com/terabyte-trifler/antibody/watcher/internal/medic"
	"github.com/terabyte-trifler/antibody/watcher/internal/watch"
	"github.com/terabyte-trifler/antibody/watcher/srchash"
)

type source struct {
	rpc string
	c   *chain.Client
}

func (s source) Fetch(ctx context.Context, pkg string) (map[string]string, error) {
	return srchash.Fetch(ctx, s.rpc, pkg)
}
func (s source) StatusJSON(pkg string) (string, error) { return s.c.String(pkg, "StatusJSON()") }

func main() {
	cfgPath := flag.String("config", "config/gnodev.yaml", "watcher config")
	jobPath := flag.String("job", "", "job JSON (queue file, or a done/failed result)")
	ruleBased := flag.Bool("rule-based", false, "skip the model")
	showPrompt := flag.Bool("prompt", false, "print the user prompt instead of calling the model")
	flag.Parse()
	die := func(err error) { fmt.Fprintln(os.Stderr, "medic:", err); os.Exit(1) }

	cfg, err := watch.LoadConfig(*cfgPath)
	if err != nil {
		die(err)
	}
	b, err := os.ReadFile(*jobPath)
	if err != nil {
		die(err)
	}
	var wrap struct {
		Job *medic.Job `json:"job"`
	}
	var j medic.Job
	if json.Unmarshal(b, &wrap) == nil && wrap.Job != nil {
		j = *wrap.Job
	} else if err := json.Unmarshal(b, &j); err != nil {
		die(err)
	}
	c, err := chain.Dial(cfg.RPC, cfg.ChainID)
	if err != nil {
		die(err)
	}
	timeout := time.Duration(cfg.Medic.TimeoutS) * time.Second
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	ev := medic.Collect(ctx, source{cfg.RPC, c}, j)
	if *showPrompt {
		fmt.Println(medic.UserPrompt(ev, ""))
		return
	}
	var an medic.Analyzer
	if cfg.Medic.Model != "" && !*ruleBased {
		an = medic.NewClaude(cfg.Medic.Model, cfg.Medic.Effort, timeout)
	}
	start := time.Now()
	o := medic.Analyze(ctx, an, ev)
	md := medic.Render(o, ev, medic.Links{Gnoweb: cfg.Medic.Gnoweb, ExplorerTx: cfg.Medic.ExplorerTx, Web: cfg.Medic.Web, Registry: cfg.Registry})
	fmt.Fprintf(os.Stderr, "model=%s prompt=%s fallback=%v why=%q bytes=%d ms=%d\n", o.Model, o.PromptVersion, o.Fallback, o.Why, len(md), time.Since(start).Milliseconds())
	fmt.Print(md)
}
