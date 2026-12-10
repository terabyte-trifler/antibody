// PKGPATH: gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/user
package user

import "gno.land/r/g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5/abbench"

func main(cur realm) {
	abbench.Deposit(cross(cur), 1000)
	abbench.Withdraw(cross(cur), 10)
	abbench.WithdrawGuarded(cross(cur), 10)
	println("ok")
}

// Output:
// ok
