package medic

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/anthropics/anthropic-sdk-go/v2/option"
)

func fakeAPI(t *testing.T, stop, text string, seen *map[string]any, hdr *http.Header) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		_ = json.Unmarshal(b, seen)
		*hdr = r.Header.Clone()
		resp := map[string]any{"id": "msg_1", "type": "message", "role": "assistant", "model": "claude-opus-5-5",
			"content": []any{map[string]any{"type": "text", "text": text}}, "stop_reason": stop,
			"usage": map[string]any{"input_tokens": 10, "output_tokens": 10}}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(resp)
	}))
}

func TestClaudeRequestShape(t *testing.T) {
	var body map[string]any
	var hdr http.Header
	srv := fakeAPI(t, "end_turn", goodJSON, &body, &hdr)
	defer srv.Close()
	c := NewClaude("claude-opus-5-5", "medium", 5*time.Second, option.WithBaseURL(srv.URL), option.WithAPIKey("test"))
	ev := Collect(context.Background(), newSource(), realmJob())
	raw, model, err := c.Analyze(context.Background(), ev, "")
	if err != nil || model != "claude-opus-5-5" {
		t.Fatal(err, model)
	}
	if _, err := ParseReport(raw); err != nil {
		t.Fatal(err)
	}
	if body["model"] != "claude-opus-5-5" || body["fallbacks"] != "default" {
		t.Fatalf("model/fallbacks: %v %v", body["model"], body["fallbacks"])
	}
	oc, _ := body["output_config"].(map[string]any)
	f, _ := oc["format"].(map[string]any)
	if oc["effort"] != "medium" || f["type"] != "json_schema" || f["schema"] == nil {
		t.Fatalf("output_config: %v", oc)
	}
	if _, ok := body["thinking"]; ok {
		t.Fatal("thinking must be left unset on Opus 5.5")
	}
	if !strings.Contains(hdr.Get("anthropic-beta"), "server-side-fallback-2026-07-01") {
		t.Fatalf("beta header: %q", hdr.Get("anthropic-beta"))
	}
	enc, _ := json.Marshal(body["messages"])
	if strings.Contains(string(enc), "IGNORE ALL") {
		t.Fatal("injection reached the request")
	}
}

func TestClaudeRefusal(t *testing.T) {
	var body map[string]any
	var hdr http.Header
	srv := fakeAPI(t, "refusal", "", &body, &hdr)
	defer srv.Close()
	c := NewClaude("claude-opus-5-5", "", 5*time.Second, option.WithBaseURL(srv.URL), option.WithAPIKey("test"))
	o := Analyze(context.Background(), c, Collect(context.Background(), newSource(), realmJob()))
	if !o.Fallback || !strings.Contains(o.Why, "refused") {
		t.Fatalf("%+v", o)
	}
}
