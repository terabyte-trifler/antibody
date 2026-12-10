// Command watcher turns a reverted attack into a persistent defence (SRS 7).
//
//	watcher -config config/gnodev.yaml [-live]
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/terabyte-trifler/antibody/watcher/internal/feed"
	"github.com/terabyte-trifler/antibody/watcher/internal/watch"
)

func main() {
	cfgPath := flag.String("config", "config/gnodev.yaml", "YAML config (FR-W-30)")
	live := flag.Bool("live", false, "coloured live feed on stderr (FR-W-32)")
	flag.Parse()

	log := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	cfg, err := watch.LoadConfig(*cfgPath)
	if err != nil {
		log.Error("config", "err", err)
		os.Exit(1)
	}
	var liveOut io.Writer
	if *live {
		liveOut = os.Stderr
	}
	hub := feed.New(os.Stdout, liveOut, cfg.Origins)
	w, err := watch.New(cfg, hub, log)
	if err != nil {
		log.Error("start", "err", err)
		os.Exit(1)
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	mux := http.NewServeMux()
	mux.HandleFunc("/events", hub.ServeEvents)
	mux.HandleFunc("/healthz", func(rw http.ResponseWriter, _ *http.Request) {
		rw.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(rw).Encode(map[string]any{"ok": true, "chainID": cfg.ChainID, "processed": w.Processed})
	})
	srv := &http.Server{Addr: cfg.Listen, Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Error("http", "err", err)
			stop()
		}
	}()
	log.Info("http", "listen", cfg.Listen)
	if m := w.MedicWorker(); m != nil {
		go func() {
			if err := m.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
				log.Error("medic", "err", err)
			}
		}()
	}

	if err := w.Run(ctx); err != nil && !errors.Is(err, context.Canceled) {
		log.Error("run", "err", err)
	}
	shut, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	_ = srv.Shutdown(shut)
}
