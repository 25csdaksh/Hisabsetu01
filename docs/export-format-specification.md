# Export Format Specification

## 1. CSV (`text/csv; charset=utf-8`)
- **Encoding**: UTF-8 with BOM (`\uFEFF`) for reliable Excel/Sheets rendering of **English**, **Hindi (हिन्दी)**, and **Gujarati (ગુજરાતી)** text.
- **RFC 4180 Quoting**: Fields containing `,`, `"`, `\r`, or `\n` are double-quoted with internal quotes doubled (`""`).
- **Formula Injection Protection**: Leading `=`, `+`, `-`, `@`, `\t`, and `\r` characters are prefixed with a single quote (`'`).
- **Amounts**: Stored in integer minor units (`amountMinor`, `openingBalanceMinor`, `currentBalanceMinor`) alongside ISO `currency`.

## 2. JSON (`application/json; charset=utf-8`)
- **Schema Version**: `1.0.0`.
- **Metadata**: `exportedAt` (ISO 8601), `exportType`, `timezone` (IANA), `preferredCurrency`, and applied `filters`.
- **Relationships**: Preserved via stable stringified MongoDB ObjectIds (`walletId`, `groupId`, `sourceWalletId`, `destinationWalletId`).

## 3. ZIP (`application/zip`)
Structured archive generated via `jszip` (`DEFLATE`):
```text
hisabsetu-export/
  manifest.json              # Export metadata + per-file SHA-256 checksums & sizes
  profile/
    user.json
    preferences.json
  wallets/
    wallets.json
    transfers.json
  expenses/
    expenses.json
    categories.json
  groups/
    groups.json
    members.json
    group-expenses.json
    settlements.json
  receipts/
    receipt-metadata.json
  notifications/
    notifications.json
  reminders/
    reminders.json
```
