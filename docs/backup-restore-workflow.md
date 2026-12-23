# Backup Restore Workflow

## Two-Step Safe Restore
1. **Preview (`POST /api/v1/backups/restore/preview`)**:
   - Validates JSON structure, `schemaVersion === '1.0.0'`, and optional `expectedChecksum`.
   - Counts incoming `wallets`, `expenses`, `transfers`, `categories`, and `reminders`.
   - Queries existing user records to report `conflicts` (`existingWallets`, `existingExpenses`, etc.) without mutating any data.
2. **Confirm (`POST /api/v1/backups/restore/confirm`)**:
   - Requires `confirmRestore: true` in the Zod-validated body (`restoreConfirmSchema`).
   - Runs inside `runWithTransaction` (MongoDB atomic transaction where supported).
   - Forces `userId = req.auth.userId` on all restored documents (preventing cross-user data injection).
   - Skips existing record IDs safely (`skippedDuplicates`) rather than overwriting or duplicating transactions.

## Canonical Balance Reconstruction (No Double-Counting)
During restore, wallets are never blindly restored with stale `currentBalanceMinor` values before re-applying expenses/transfers. Instead, after inserting non-duplicate expenses and transfers, `backupService.confirmRestore` recalculates every user wallet's `currentBalanceMinor` from canonical records:
```text
currentBalanceMinor = openingBalanceMinor - sum(expenses) - sum(outgoingTransfers) + sum(incomingTransfers)
```
Shared group ledgers are intentionally excluded from personal restore to protect other group members' balances.
