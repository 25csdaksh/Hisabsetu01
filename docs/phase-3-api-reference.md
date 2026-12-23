# HisabSetu — Phase 3 API Reference

All endpoints require `Authorization: Bearer <accessToken>`.

## Wallets (`/api/v1/wallets`)
- `POST /` — Create wallet
- `GET /` — List wallets (`?includeArchived=true&search=`)
- `GET /:id` — Get wallet details
- `PATCH /:id` — Update wallet metadata
- `PATCH /:id/archive` — Archive wallet
- `PATCH /:id/restore` — Restore archived wallet
- `PATCH /:id/default` — Set default wallet
- `DELETE /:id` — Safely delete zero-balance unused wallet

## Expenses (`/api/v1/expenses`)
- `POST /` — Create expense (deducts wallet balance)
- `GET /` — List expenses (`page`, `limit`, `search`, `category`, `walletId`, `paymentMethod`, `startDate`, `endDate`, `sortBy`, `sortOrder`)
- `GET /:id` — Get expense details
- `PATCH /:id` — Update expense (adjusts wallet balance delta)
- `DELETE /:id` — Soft-delete expense (reverses wallet balance)

## Wallet Transfers (`/api/v1/wallet-transfers`)
- `POST /` — Execute wallet-to-wallet transfer
- `GET /` — List transfers (`page`, `limit`, `walletId`)
- `GET /:id` — Get transfer details

## Categories & Transactions
- `GET /api/v1/categories` — List 14 default + user custom categories
- `POST /api/v1/categories` — Create custom category
- `GET /api/v1/transactions` — Unified recent expenses & transfers
