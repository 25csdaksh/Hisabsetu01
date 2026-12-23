# HisabSetu — Receipt & Attachment API Reference

All endpoints require `Authorization: Bearer <accessToken>` (except `GET /attachments/:attachmentId/file`, which validates HMAC signature + expiry + ownership/membership).

## Receipts (`/api/v1/receipts`)
- `POST /upload` — Upload receipt image or PDF (`multipart/form-data` field `file`)
- `GET /` — List user's receipt scans
- `GET /:receiptId` — Get receipt scan details
- `POST /:receiptId/process` — Run OCR (`eng | hin | guj`)
- `PATCH /:receiptId/review` — Save manual edits to extracted fields
- `POST /:receiptId/confirm` — Confirm and create personal expense via Phase 3 service
- `POST /:receiptId/cancel` — Cancel pending scan
- `DELETE /:receiptId` — Delete unconfirmed scan and file

## Attachments (`/api/v1/attachments` & `/api/v1/transactions`)
- `POST /attachments/upload` — Upload attachment (optionally linked to `personal_expense` or `group_expense`)
- `GET /attachments/:attachmentId` — Get attachment metadata + fresh signed URL
- `GET /attachments/:attachmentId/file` — Serve file via signed URL
- `GET /transactions/:transactionType/:transactionId/attachments` — List attachments for a transaction
- `DELETE /attachments/:attachmentId` — Delete attachment and unlink from transaction
