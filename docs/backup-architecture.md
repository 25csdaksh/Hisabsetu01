# Backup Architecture

## User Backups vs. MongoDB Atlas Backups
- **User Application Backups (`BackupModel`)**: On-demand, user-scoped snapshots of a single user's personal financial records (wallets, expenses, transfers, categories, reminders, and authorized metadata) for portability and self-service recovery.
- **MongoDB Atlas Backups**: Infrastructure-level automated cluster snapshots and Point-in-Time Recovery (PITR) managed by MongoDB Atlas for full disaster recovery.
- **Important**: User-initiated backups complement—and **do not replace**—MongoDB Atlas automated backups or PITR.

## Backup Lifecycle
1. `POST /api/v1/backups`: Gathers full user data (`schemaVersion: '1.0.0'`), optionally encrypts with AES-256-GCM, computes SHA-256 checksum, stores in private storage (`backups/<userId>/`), and persists `BackupModel` with a 30-day retention (`expiresAt`).
2. `POST /api/v1/backups/:backupId/verify`: Reads private storage, verifies SHA-256 checksum, and validates decryption tag if encrypted.
3. `GET /api/v1/backups/:backupId/download`: Verifies ownership, expiry, and SHA-256 checksum before streaming decrypted JSON.
4. `DELETE /api/v1/backups/:backupId`: Deletes the private storage object and marks the backup record `deleted`.
