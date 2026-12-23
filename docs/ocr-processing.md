# HisabSetu — OCR Processing

- **Engine**: `tesseract.js` (`createWorker`) in `apps/api/src/services/ocr.service.ts`.
- **Languages**: `eng` (English), `hin` (Hindi), `guj` (Gujarati). Note: live `tesseract.js` recognition requires downloading/having the corresponding `.traineddata` language files at runtime; PDF files bypass image OCR and open directly for manual entry.
- **Parser**: `parseReceiptText()` extracts merchant, date, time, total, subtotal, tax/GST, discount, payment method, invoice number, currency, line items, and sets `requiresManualVerification: true` when confidence < 70 or key fields are missing.
