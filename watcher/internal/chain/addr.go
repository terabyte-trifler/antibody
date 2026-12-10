package chain

import "github.com/gnolang/gno/tm2/pkg/crypto"

func mustAddr(s string) crypto.Address {
	a, err := crypto.AddressFromBech32(s)
	if err != nil {
		panic(err)
	}
	return a
}
