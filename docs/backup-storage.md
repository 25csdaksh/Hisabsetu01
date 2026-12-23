# Backup Storage Architecture

## StorageProvider Interface
`apps/api/src/services/storage.service.ts` defines a clean `StorageProvider` abstraction:
- `savePrivateFile({ userId, buffer, extension, subDir })`
- `readPrivateFile(storageKey)`
- `statPrivateFile(storageKey)`
- `deletePrivateFile(storageKey)`

## Private Key Layout
- Exports: `exports/<userId>/<random40hex>.<csv|json|zip>`
- Backups: `backups/<userId>/<random40hex>.<hsb|json>`
- Attachments & Receipts: `<userId>/<random40hex>.<ext>`

## Access Guarantees
- Files are stored outside public static directories (`STORAGE_LOCAL_DIR`, default `./storage/private`).
- No permanent public URLs are exposed.
- Downloads are served exclusively through authenticated controller endpoints (`GET /api/v1/exports/:exportId/download`, `GET /api/v1/backups/:backupId/download`) after verifying `req.auth.userId` ownership, expiry, and SHA-256 checksum.
