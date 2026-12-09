package gatepkg

import "testing"

func TestJSONEnvelope(t *testing.T) {
	got := JSONEnvelope(7, `{"a":`+Quote(`x"y`)+`}`)
	want := `{"height":7,"data":{"a":"x\"y"}}`
	if got != want {
		t.Fatalf("got %s want %s", got, want)
	}
}
