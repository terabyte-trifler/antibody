package jsonw

import "testing"

// bs is a backslash, built at runtime so no tool can decode the escapes.
const bs = string(rune(92))

func TestString(t *testing.T) {
	cases := []struct{ in, want string }{
		{"plain", `"plain"`},
		{`q"b\`, `"q\"b\\"`},
		{"nl\n\ttab", `"nl\n\ttab"`},
		{"\x01\x1f", `"` + bs + `u0001` + bs + `u001f"`},
		{"<script>&", `"` + bs + `u003cscript` + bs + `u003e` + bs + `u0026"`},
		{"é😀", `"é😀"`},
		{"bad\xffbyte", "\"bad\xef\xbf\xbdbyte\""},
	}
	for _, c := range cases {
		if got := String(c.in); got != c.want {
			t.Errorf("String(%q) = %s, want %s", c.in, got, c.want)
		}
	}
}

func TestObjectArrayEnvelope(t *testing.T) {
	got := Envelope(9, Object("a", Int(1), "b", Array([]string{Bool(true), String("x")})))
	want := `{"height":9,"data":{"a":1,"b":[true,"x"]}}`
	if got != want {
		t.Fatalf("got %s want %s", got, want)
	}
}
