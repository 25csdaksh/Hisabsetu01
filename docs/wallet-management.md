# HisabSetu — Wallet Management

## Data Model (`wallets`)
- `userId`, `name` (unique per user), `type` (`cash`, `bank`, `upi`, `digital_wallet`, `custom`), `openingBalanceMinor`, `currentBalanceMinor`, `currency` (default `INR`), `isDefault`, `isActive`, `isArchived`.

## Lifecycle & Safeguards
- **Default Wallet**: First active wallet is automatically marked `isDefault: true`. Setting a new default atomically clears previous defaults.
- **Archiving**: Archived wallets cannot accept new expenses or transfers. Archiving a default wallet promotes another active wallet if available.
- **Safe Deletion**: Wallets with non-zero balances or any historical expenses/transfers cannot be deleted (`409 CONFLICT`) — users must transfer funds or archive instead.
