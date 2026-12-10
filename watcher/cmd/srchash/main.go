// Command srchash prints the normalized source-structure hash (FR-R-16) of a
// Gno package directory or of a deployed package.
//
//	srchash <dir>
//	srchash -rpc http://127.0.0.1:26657 gno.land/r/<addr>/<name>
package main

import (
	"context"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"time"

	"github.com/terabyte-trifler/antibody/watcher/srchash"
)

func main() {
	rpc := flag.String("rpc", "", "node RPC; when set, the argument is a deployed package path")
	flag.Parse()
	if flag.NArg() != 1 {
		fmt.Fprintln(os.Stderr, "usage: srchash [-rpc URL] <dir | pkgpath>")
		os.Exit(2)
	}
	var h string
	var err error
	if *rpc != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		h, err = srchash.HashDeployed(ctx, *rpc, flag.Arg(0))
	} else {
		h, err = hashDir(flag.Arg(0))
	}
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	fmt.Println(h)
}

func hashDir(dir string) (string, error) {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return "", err
	}
	files := map[string]string{}
	for _, e := range ents {
		if e.IsDir() || !srchash.IsSource(e.Name()) {
			continue
		}
		b, err := os.ReadFile(filepath.Join(dir, e.Name()))
		if err != nil {
			return "", err
		}
		files[e.Name()] = string(b)
	}
	return srchash.Hash(files)
}
