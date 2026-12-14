// Package feed records watcher decisions: one JSON line per event on the
// log (FR-W-31), an optional coloured terminal feed (FR-W-32), and the
// read-only SSE stream GET /events with a 50-event replay, 15 s heartbeat
// and CORS limited to configured origins (FR-W-35).
package feed

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

// Event types (web/lib/types.ts EventType).
const (
	Signal          = "signal"
	Trip            = "trip"
	LogTrip         = "logtrip"
	Publish         = "publish"
	AutopsyQueued   = "autopsy-queued"
	AutopsyAttached = "autopsy-attached"
	LabReset        = "lab-reset"
)

// Event is one decision record. It carries no secrets.
type Event struct {
	Type       string `json:"type"`
	Realm      string `json:"realm"`
	RuleID     string `json:"ruleID"`
	Caller     string `json:"caller"`
	TxHash     string `json:"txHash"`
	Height     int64  `json:"height"`
	AntibodyID string `json:"antibodyID,omitempty"`
	AutopsyID  string `json:"autopsyID,omitempty"`
	TS         string `json:"ts"`

	Code       string `json:"code,omitempty"`
	CallerPath string `json:"callerPath,omitempty"`
	Detail     string `json:"detail,omitempty"`
	AttackTx   string `json:"attackTx,omitempty"`
	AttackH    int64  `json:"attackHeight,omitempty"`
	Error      string `json:"error,omitempty"`
}

const replay = 50

// Hub fans events out to the log, the terminal and SSE subscribers.
type Hub struct {
	mu      sync.Mutex
	recent  []Event
	subs    map[chan Event]struct{}
	log     io.Writer
	live    io.Writer // nil unless terminal feed mode
	origins map[string]bool
	now     func() time.Time
}

// New makes a hub. log gets JSON lines; live (may be nil) gets coloured lines.
func New(log, live io.Writer, origins []string) *Hub {
	h := &Hub{subs: map[chan Event]struct{}{}, log: log, live: live, origins: map[string]bool{}, now: time.Now}
	for _, o := range origins {
		h.origins[o] = true
	}
	return h
}

// Emit stamps and records an event.
func (h *Hub) Emit(e Event) Event {
	if e.TS == "" {
		e.TS = h.now().UTC().Format(time.RFC3339Nano)
	}
	b, _ := json.Marshal(e)
	h.mu.Lock()
	defer h.mu.Unlock()
	fmt.Fprintln(h.log, string(b))
	if h.live != nil {
		fmt.Fprintln(h.live, colour(e))
	}
	h.recent = append(h.recent, e)
	if len(h.recent) > replay {
		h.recent = h.recent[len(h.recent)-replay:]
	}
	for c := range h.subs {
		select {
		case c <- e:
		default: // slow subscriber: drop rather than block the watcher
		}
	}
	return e
}

// Recent returns a copy of the replay buffer.
func (h *Hub) Recent() []Event {
	h.mu.Lock()
	defer h.mu.Unlock()
	return append([]Event(nil), h.recent...)
}

func (h *Hub) subscribe() (chan Event, []Event) {
	c := make(chan Event, 64)
	h.mu.Lock()
	defer h.mu.Unlock()
	h.subs[c] = struct{}{}
	return c, append([]Event(nil), h.recent...)
}

func (h *Hub) unsubscribe(c chan Event) {
	h.mu.Lock()
	defer h.mu.Unlock()
	delete(h.subs, c)
}

// cors sets Access-Control-Allow-Origin only for configured origins.
func (h *Hub) cors(w http.ResponseWriter, r *http.Request) {
	if o := r.Header.Get("Origin"); o != "" && (h.origins[o] || h.origins["*"]) {
		w.Header().Set("Access-Control-Allow-Origin", o)
		w.Header().Set("Vary", "Origin")
	}
}

// Heartbeat is the SSE keep-alive interval.
var Heartbeat = 15 * time.Second

// ServeEvents is GET /events.
func (h *Hub) ServeEvents(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "GET only", http.StatusMethodNotAllowed)
		return
	}
	fl, ok := w.(http.Flusher)
	if !ok {
		http.Error(w, "streaming unsupported", http.StatusInternalServerError)
		return
	}
	h.cors(w, r)
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-cache")
	w.Header().Set("X-Accel-Buffering", "no")
	c, past := h.subscribe()
	defer h.unsubscribe(c)
	// Send bytes at once: proxies such as Cloudflare hold the response
	// headers until the first body bytes arrive, which would stall
	// EventSource on a quiet stream.
	fmt.Fprint(w, ": connected\n\n")
	for _, e := range past {
		writeEvent(w, e)
	}
	fl.Flush()
	tick := time.NewTicker(Heartbeat)
	defer tick.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case e := <-c:
			writeEvent(w, e)
			fl.Flush()
		case <-tick.C:
			fmt.Fprint(w, ": heartbeat\n\n")
			fl.Flush()
		}
	}
}

func writeEvent(w io.Writer, e Event) {
	b, _ := json.Marshal(e)
	fmt.Fprintf(w, "event: %s\ndata: %s\n\n", e.Type, b)
}

const (
	reset  = "\x1b[0m"
	red    = "\x1b[31m"
	green  = "\x1b[32m"
	yellow = "\x1b[33m"
	cyan   = "\x1b[36m"
	dim    = "\x1b[2m"
)

func colour(e Event) string {
	c := cyan
	switch e.Type {
	case Signal:
		c = yellow
	case Trip:
		c = red
	case Publish, AutopsyAttached, LabReset:
		c = green
	}
	s := fmt.Sprintf("%s#%d%s %s%-16s%s %s", dim, e.Height, reset, c, e.Type, reset, e.Realm)
	if e.Code != "" {
		s += " " + e.Code + ":" + e.RuleID
	} else if e.RuleID != "" {
		s += " " + e.RuleID
	}
	if e.AntibodyID != "" {
		s += " antibody #" + e.AntibodyID
	}
	if e.Error != "" {
		s += " " + red + "error: " + e.Error + reset
	}
	return s
}
