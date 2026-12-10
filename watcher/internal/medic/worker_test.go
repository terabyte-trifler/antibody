package medic

import (
	"context"
	"strings"
	"testing"

	"github.com/terabyte-trifler/antibody/watcher/internal/feed"
)

type fakeAttacher struct {
	n    int
	last struct{ id, md, model, pv string }
	err  error
}

func (f *fakeAttacher) Attach(id, md, model, pv string) (Attached, error) {
	f.n++
	f.last.id, f.last.md, f.last.model, f.last.pv = id, md, model, pv
	if f.err != nil {
		return Attached{}, f.err
	}
	return Attached{AutopsyID: string(rune('0' + f.n)), TxHash: "h", Height: 50}, nil
}

func TestWorkerProcessAndLabRepeat(t *testing.T) {
	att := &fakeAttacher{}
	var events []feed.Event
	w := &Worker{Dir: t.TempDir(), Source: newSource(), Analyzer: &scripted{outs: []string{goodJSON, goodJSON}},
		Attacher: att, Links: links, Emit: func(e feed.Event) { events = append(events, e) }}
	j := realmJob()
	j.Lab = true
	res := w.Process(context.Background(), j)
	if res.Error != "" || res.AutopsyID != "1" || res.Fallback || att.last.model != "claude-opus-5-5" || att.last.pv != PromptVersion {
		t.Fatalf("%+v", res)
	}
	if len(events) != 1 || events[0].Type != feed.AutopsyAttached || events[0].AutopsyID != "1" || events[0].AntibodyID != "7" {
		t.Fatalf("%+v", events)
	}
	j.AntibodyID = "8"
	res = w.Process(context.Background(), j)
	if res.Repeat != "1" || !strings.Contains(att.last.md, "Repeat of [autopsy #1]") || att.last.id != "8" {
		t.Fatalf("FR-M-17 repeat: %+v\n%s", res, att.last.md)
	}
	// a non-lab job with the same hash is analysed afresh
	j.Lab, j.AntibodyID = false, "9"
	if res = w.Process(context.Background(), j); res.Repeat != "" {
		t.Fatal("non-lab job reused an autopsy")
	}
}

func TestWorkerAttachErrors(t *testing.T) {
	att := &fakeAttacher{err: ErrAlreadyAttached}
	w := &Worker{Dir: t.TempDir(), Source: newSource(), Attacher: att}
	if res := w.Process(context.Background(), realmJob()); res.Error != "" || att.n != 1 {
		t.Fatalf("already attached is done, not retried: %+v n=%d", res, att.n)
	}
	att = &fakeAttacher{err: ErrPermanent}
	w.Attacher = att
	if res := w.Process(context.Background(), realmJob()); res.Error == "" || att.n != 1 {
		t.Fatalf("permanent error: %+v n=%d", res, att.n)
	}
}
