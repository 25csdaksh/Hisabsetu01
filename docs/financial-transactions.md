# HisabSetu — Wallet Transfers & Financial Transactions

## Wallet Transfers (`wallet_transfers`)
- Transfers move funds between two active, non-archived wallets owned by the same user with matching currencies.
- Self-transfers and overdrafts (`fromWallet.currentBalanceMinor < amountMinor`) are rejected.
- Transfers are **never** classified as personal expenses.
- Each transfer generates `linkedDebitTransactionId` and `linkedCreditTransactionId` and supports `idempotencyKey`.
- On replica sets, debit, credit, transfer creation, and audit logging execute inside a MongoDB transaction. On standalone MongoDB, debit uses conditional atomic `$gte` matching and compensates if credit fails.

## Unified Transaction History (`GET /api/v1/transactions`)
- Combines non-deleted `expenses` and `wallet_transfers` sorted by date descending without duplicating storage records.
