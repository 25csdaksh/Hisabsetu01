# HisabSetu — Personal Expense Management

## Data Model (`expenses`)
- `userId`: Owner reference (derived exclusively from verified JWT `req.auth.userId`).
- `walletId`: Reference to an active, non-archived wallet owned by `userId`.
- `amountMinor`: Positive integer in wallet's minor currency units (e.g., paise for INR).
- `category`, `subcategory`, `transactionDate`, `paymentMethod`, `description`, `notes`, `tags`, `location`, `attachmentIds`.
- `idempotencyKey`: Optional unique key scoped to `(userId, idempotencyKey)` to prevent duplicate creation on network retries.
- `isDeleted`, `deletedAt`: Soft-delete flags preserving audit history.

## Balance Impact Rules (via `@hisabsetu/calculations`)
- **Create**: `Wallet.currentBalanceMinor += calculateExpenseCreateDelta(amountMinor)` (`-amountMinor`).
- **Update**: `calculateExpenseEditDeltas()` reverses old impact and applies new impact across either the same wallet (`oldAmount - newAmount`) or two wallets (`+oldAmount` on old wallet, `-newAmount` on new wallet).
- **Delete**: `Wallet.currentBalanceMinor += calculateExpenseDeleteDelta(amountMinor)` (`+amountMinor`).
- **Default Categories**: 14 built-in categories plus user-created custom categories (`expense_categories`).
