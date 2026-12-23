# HisabSetu — Receipt Scanner Architecture

- **Flow**: Upload (`POST /receipts/upload`) → OCR Processing (`POST /receipts/:id/process`) → Editable Review (`PATCH /receipts/:id/review`) → Explicit User Confirmation (`POST /receipts/:id/confirm`).
- **Safety Invariant**: OCR never creates an expense automatically; confirmation delegates to Phase 3 `expenseService.createExpense()` with an `idempotencyKey` and links the uploaded attachment.
