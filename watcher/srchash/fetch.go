package srchash

import (
	"context"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
)

// Fetch reads a deployed package's files from a node through vm/qfile.
func Fetch(ctx context.Context, rpc, pkgPath string) (map[string]string, error) {
	list, err := qfile(ctx, rpc, pkgPath)
	if err != nil {
		return nil, err
	}
	files := map[string]string{}
	for _, name := range strings.Split(strings.TrimSpace(list), "\n") {
		if !IsSource(name) {
			continue
		}
		src, err := qfile(ctx, rpc, pkgPath+"/"+name)
		if err != nil {
			return nil, err
		}
		files[name] = src
	}
	return files, nil
}

// HashDeployed is Fetch followed by Hash.
func HashDeployed(ctx context.Context, rpc, pkgPath string) (string, error) {
	files, err := Fetch(ctx, rpc, pkgPath)
	if err != nil {
		return "", err
	}
	return Hash(files)
}

func qfile(ctx context.Context, rpc, data string) (string, error) {
	u := strings.TrimRight(rpc, "/") + "/abci_query?path=" + url.QueryEscape(`"vm/qfile"`) +
		"&data=0x" + hex.EncodeToString([]byte(data))
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return "", err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	var r struct {
		Result struct {
			Response struct {
				ResponseBase struct {
					Error any
					Data  string
					Log   string
				}
			} `json:"response"`
		} `json:"result"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&r); err != nil {
		return "", fmt.Errorf("srchash: qfile %s: %w", data, err)
	}
	rb := r.Result.Response.ResponseBase
	if rb.Error != nil {
		return "", fmt.Errorf("srchash: qfile %s: %s", data, rb.Log)
	}
	b, err := base64.StdEncoding.DecodeString(rb.Data)
	return string(b), err
}
