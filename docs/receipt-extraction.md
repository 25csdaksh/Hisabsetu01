# HisabSetu — Smart Receipt Extraction

- Extracted fields are stored on `ReceiptScanModel` alongside `confidence` and `fieldConfidences`.
- On Web (`ReceiptScannerPage.tsx`) and Mobile (`scanner.tsx`), users can edit merchant/title, amount, date, wallet, category, payment method, and notes before confirming.
- Duplicate receipt detection checks `sha256Hash` against previously completed/confirmed scans for the same user (`isPossibleDuplicate`).
