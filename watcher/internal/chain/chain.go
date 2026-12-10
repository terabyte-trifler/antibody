// Package chain wraps the node RPC (block ingestion and qeval reads) and
// signing through a gnokey keybase (FR-W-23: keys never live in source,
// config or logs; the password comes from a file or an env var).
package chain

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"sync"

	"github.com/gnolang/gno/gno.land/pkg/gnoclient"
	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	"github.com/gnolang/gno/tm2/pkg/amino"
	rpcclient "github.com/gnolang/gno/tm2/pkg/bft/rpc/client"
	"github.com/gnolang/gno/tm2/pkg/bft/types"
	"github.com/gnolang/gno/tm2/pkg/crypto/keys"
	"github.com/gnolang/gno/tm2/pkg/std"
)

// Client reads the chain.
type Client struct {
	rpc     rpcclient.Client
	q       *gnoclient.Client
	ChainID string
}

// Dial connects to a node RPC.
func Dial(rpcURL, chainID string) (*Client, error) {
	rpc, err := rpcclient.NewHTTPClient(rpcURL)
	if err != nil {
		return nil, err
	}
	return &Client{rpc: rpc, q: &gnoclient.Client{RPCClient: rpc}, ChainID: chainID}, nil
}

// Latest returns the latest block height.
func (c *Client) Latest(ctx context.Context) (int64, error) {
	st, err := c.rpc.Status(ctx, nil)
	if err != nil {
		return 0, err
	}
	return st.SyncInfo.LatestBlockHeight, nil
}

// Tx is one transaction of a block with its result.
type Tx struct {
	Hash string // base64 of the tx hash, as gnokey prints it
	OK   bool
	Log  string
	Msgs []std.Msg
}

// Block returns the block's transactions with their DeliverTx results.
func (c *Client) Block(ctx context.Context, h int64) ([]Tx, error) {
	b, err := c.rpc.Block(ctx, &h)
	if err != nil {
		return nil, fmt.Errorf("block %d: %w", h, err)
	}
	if len(b.Block.Txs) == 0 {
		return nil, nil
	}
	br, err := c.rpc.BlockResults(ctx, &h)
	if err != nil {
		return nil, fmt.Errorf("block_results %d: %w", h, err)
	}
	out := make([]Tx, 0, len(b.Block.Txs))
	for i, raw := range b.Block.Txs {
		t := Tx{Hash: base64.StdEncoding.EncodeToString(types.Tx(raw).Hash())}
		if i < len(br.Results.DeliverTxs) {
			r := br.Results.DeliverTxs[i]
			t.OK = r.Error == nil
			t.Log = r.Log
		}
		var tx std.Tx
		if err := amino.Unmarshal(raw, &tx); err == nil {
			t.Msgs = tx.Msgs
		}
		out = append(out, t)
	}
	return out, nil
}

// QEval evaluates pkg.expr and returns the raw Gno-formatted result.
func (c *Client) QEval(pkg, expr string) (string, error) {
	s, _, err := c.q.QEval(pkg, expr)
	return s, err
}

var gnoString = regexp.MustCompile(`(?s)^\((".*")\s+string\)\s*$`)

// UnquoteString turns qeval's `("..." string)` into the Go string.
func UnquoteString(raw string) (string, error) {
	m := gnoString.FindStringSubmatch(strings.TrimSpace(raw))
	if m == nil {
		return "", fmt.Errorf("not a string result: %.80s", raw)
	}
	return strconv.Unquote(m[1])
}

// String calls a string-returning getter.
func (c *Client) String(pkg, expr string) (string, error) {
	raw, err := c.QEval(pkg, expr)
	if err != nil {
		return "", err
	}
	return UnquoteString(raw)
}

// JSON calls a {"height","data"} getter and decodes data into v.
func (c *Client) JSON(pkg, expr string, v any) (int64, error) {
	s, err := c.String(pkg, expr)
	if err != nil {
		return 0, err
	}
	var env struct {
		Height int64           `json:"height"`
		Data   json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal([]byte(s), &env); err != nil {
		return 0, err
	}
	return env.Height, json.Unmarshal(env.Data, v)
}

// Signer sends MsgCalls with one keybase key.
type Signer struct {
	mu        sync.Mutex // one in-flight sequence at a time: watcher and Medic share the key
	gc        *gnoclient.Client
	Addr      string
	gasFee    string
	gasWanted int64
}

// NewSigner opens key name from the keybase at home.
func (c *Client) NewSigner(home, name, password, gasFee string, gasWanted int64) (*Signer, error) {
	kb, err := keys.NewKeyBaseFromDir(home)
	if err != nil {
		return nil, err
	}
	info, err := kb.GetByNameOrAddress(name)
	if err != nil {
		return nil, fmt.Errorf("key %q: %w", name, err)
	}
	s := gnoclient.SignerFromKeybase{Keybase: kb, Account: name, Password: password, ChainID: c.ChainID}
	if err := s.Validate(); err != nil {
		return nil, fmt.Errorf("key %q: %w", name, err) // wrong password; never echo it
	}
	return &Signer{gc: &gnoclient.Client{Signer: s, RPCClient: c.rpc}, Addr: info.GetAddress().String(),
		gasFee: gasFee, gasWanted: gasWanted}, nil
}

// Result of a landed call.
type Result struct {
	Hash   string
	Height int64
	Return string // first return value when it is a string, else the raw data
}

// ErrDeliver wraps a call that landed but failed.
var ErrDeliver = errors.New("deliver failed")

// Call sends pkg.fn(args...) and waits for it to land in a block.
func (s *Signer) Call(pkg, fn string, args ...string) (Result, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	msg := vm.MsgCall{Caller: mustAddr(s.Addr), PkgPath: pkg, Func: fn, Args: args}
	res, err := s.gc.Call(gnoclient.BaseTxCfg{GasFee: s.gasFee, GasWanted: s.gasWanted}, msg)
	if res == nil {
		return Result{}, err
	}
	r := Result{Hash: base64.StdEncoding.EncodeToString(res.Hash), Height: res.Height}
	data := string(res.DeliverTx.Data)
	if v, e := UnquoteString(data); e == nil {
		r.Return = v
	} else {
		r.Return = strings.TrimSpace(data)
	}
	if err != nil {
		if res.DeliverTx.Error != nil {
			return r, fmt.Errorf("%w: %s", ErrDeliver, firstLine(res.DeliverTx.Log))
		}
		return r, err
	}
	return r, nil
}

var vmPanic = regexp.MustCompile(`VM panic: ([^\n]+)`)

func firstLine(log string) string {
	if m := vmPanic.FindStringSubmatch(log); m != nil {
		return m[1]
	}
	if i := strings.IndexByte(log, '\n'); i > 0 {
		return log[:i]
	}
	return log
}
