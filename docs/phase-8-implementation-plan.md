# HisabSetu — Phase 8 Implementation Plan (Data Export & Backup)

## 1. Repository Audit Summary
- **Stack**: npm workspaces (`constants`, `shared`, `calculations`, `validation`, `api`, `web`, `mobile`), MongoDB Atlas (`transactionsSupported: true`), Mongoose, Zod, TanStack Query, Brevo, Phase 7 `notificationService` & persistent `NotificationJob` pattern.
- **Existing Assets**: `ExportJobModel` scaffold (`apps/api/src/models/ExportJob.ts`), `storageService` (`apps/api/src/services/storage.service.ts`), `timezone.ts` (`Asia/Kolkata` boundary utilities).

## 2. Architecture Decisions
1. **Export Formats**: `csv` (UTF-8 with BOM + formula-injection neutralization `=`, `+`, `-`, `@`, `\t`, `\r`), `json` (versioned schema + metadata), and `zip` (structured folders + `manifest.json` with per-file SHA-256 checksums via `jszip`).
2. **Async Export Jobs**: Persistent `ExportJobModel` claimed atomically via `findOneAndUpdate` in `exportScheduler.ts` with retries, exponential backoff, cancellation, 24h download expiry, and bounded cursor streaming.
3. **Backup & Encryption**: `BackupModel` with private storage, SHA-256 integrity verification, and optional AES-256-GCM encryption (`BACKUP_ENCRYPTION_KEY`, 32-byte hex). Clearly distinguished from MongoDB Atlas automated snapshots/PITR.
4. **Safe Restore**: Preview-before-confirm workflow (`POST /backups/restore/preview` + `POST /backups/restore/confirm`) enforcing authenticated `userId` isolation, duplicate-ID skipping, and canonical wallet balance recalculation so balances are never double-counted.
5. **Notifications**: Dispatches `account_notice` notifications on export/backup/restore completion or failure respecting user preferences.
