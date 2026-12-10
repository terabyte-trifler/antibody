package feed

import (
	"bufio"
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestReplayLimitAndLog(t *testing.T) {
	var log bytes.Buffer
	h := New(&log, nil, nil)
	for i := 0; i < 60; i++ {
		h.Emit(Event{Type: Signal, Height: int64(i)})
	}
	r := h.Recent()
	if len(r) != 50 || r[0].Height != 10 || r[49].Height != 59 {
		t.Fatalf("replay = %d [%d..%d]", len(r), r[0].Height, r[len(r)-1].Height)
	}
	if strings.Count(log.String(), "\n") != 60 || !strings.Contains(log.String(), `"type":"signal"`) {
		t.Fatal("JSON log lines missing")
	}
}

func TestSSEReplayLiveHeartbeatAndCORS(t *testing.T) {
	var log bytes.Buffer
	h := New(&log, nil, []string{"http://localhost:3000"})
	h.Emit(Event{Type: Trip, Realm: "gno.land/r/x/v", Height: 7})
	Heartbeat = 50 * time.Millisecond
	srv := httptest.NewServer(http.HandlerFunc(h.ServeEvents))
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL, nil)
	req.Header.Set("Origin", "http://localhost:3000")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.Header.Get("Access-Control-Allow-Origin") != "http://localhost:3000" {
		t.Fatal("allowed origin not echoed")
	}
	go func() { time.Sleep(20 * time.Millisecond); h.Emit(Event{Type: Publish, AntibodyID: "3", Height: 8}) }()
	sc := bufio.NewScanner(resp.Body)
	var got []string
	for sc.Scan() && len(got) < 3 {
		l := sc.Text()
		if strings.HasPrefix(l, "data: ") || strings.HasPrefix(l, ": heartbeat") {
			got = append(got, l)
		}
	}
	if len(got) < 3 || !strings.Contains(got[0], `"type":"trip"`) || !strings.Contains(got[1], `"antibodyID":"3"`) || got[2] != ": heartbeat" {
		t.Fatalf("stream = %q", got)
	}
}

func TestCORSRejectsOtherOrigins(t *testing.T) {
	h := New(&bytes.Buffer{}, nil, []string{"http://localhost:3000"})
	srv := httptest.NewServer(http.HandlerFunc(h.ServeEvents))
	defer srv.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 300*time.Millisecond)
	defer cancel()
	req, _ := http.NewRequestWithContext(ctx, http.MethodGet, srv.URL, nil)
	req.Header.Set("Origin", "https://evil.example")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.Header.Get("Access-Control-Allow-Origin") != "" {
		t.Fatal("foreign origin allowed")
	}
}
