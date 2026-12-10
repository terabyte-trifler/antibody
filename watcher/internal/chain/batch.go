package chain

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/gnolang/gno/gno.land/pkg/gnoclient"
	"github.com/gnolang/gno/gno.land/pkg/sdk/vm"
	"github.com/gnolang/gno/tm2/pkg/amino"
)

// Spec is one call of a batch.
type Spec struct {
	Pkg, Fn string
	Args    []string
}

// Batch signs the calls with consecutive sequence numbers and broadcasts
// them without waiting in between, so separate transactions (FR-W-21) can
// land in the same block (FR-W-22). Results come back in order; a call
// that failed CheckTx or did not land has its error set, and later calls
// of the batch are not sent (their sequence would be out of order).
func (s *Signer) Batch(ctx context.Context, calls []Spec) ([]Result, []error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	res := make([]Result, len(calls))
	errs := make([]error, len(calls))
	acc, _, err := s.gc.QueryAccount(mustAddr(s.Addr))
	if err != nil {
		for i := range errs {
			errs[i] = fmt.Errorf("query account: %w", err)
		}
		return res, errs
	}
	hashes := make([][]byte, len(calls))
	sent := 0
	for i, c := range calls {
		msg := vm.MsgCall{Caller: mustAddr(s.Addr), PkgPath: c.Pkg, Func: c.Fn, Args: c.Args}
		tx, err := gnoclient.NewCallTx(gnoclient.BaseTxCfg{GasFee: s.gasFee, GasWanted: s.gasWanted}, msg)
		if err == nil {
			tx, err = s.gc.Signer.Sign(gnoclient.SignCfg{UnsignedTX: *tx, AccountNumber: acc.AccountNumber, SequenceNumber: acc.Sequence + uint64(i)})
		}
		if err == nil {
			b, merr := amino.Marshal(tx)
			if merr != nil {
				err = merr
			} else if r, berr := s.gc.RPCClient.BroadcastTxSync(ctx, b); berr != nil {
				err = berr
			} else if r.Error != nil {
				err = fmt.Errorf("check tx: %s", firstLine(r.Log))
			} else {
				hashes[i] = r.Hash
			}
		}
		if err != nil {
			errs[i] = err
			for j := i + 1; j < len(calls); j++ {
				errs[j] = errors.New("not sent: an earlier call of the batch failed")
			}
			break
		}
		sent++
	}
	for i := 0; i < sent; i++ {
		res[i], errs[i] = s.await(ctx, hashes[i])
	}
	return res, errs
}

// await polls /tx until the hash is committed (or ctx/30 s passes).
func (s *Signer) await(ctx context.Context, hash []byte) (Result, error) {
	r := Result{Hash: base64.StdEncoding.EncodeToString(hash)}
	deadline := time.Now().Add(30 * time.Second)
	for time.Now().Before(deadline) {
		tr, err := s.gc.RPCClient.Tx(ctx, hash)
		if err == nil && tr != nil {
			r.Height = tr.Height
			data := string(tr.TxResult.Data)
			if v, e := UnquoteString(data); e == nil {
				r.Return = v
			} else {
				r.Return = strings.TrimSpace(data)
			}
			if tr.TxResult.Error != nil {
				return r, fmt.Errorf("%w: %s", ErrDeliver, firstLine(tr.TxResult.Log))
			}
			return r, nil
		}
		select {
		case <-ctx.Done():
			return r, ctx.Err()
		case <-time.After(150 * time.Millisecond):
		}
	}
	return r, errors.New("tx not committed within 30 s")
}
