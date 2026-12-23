# Data Retention Policy

## Export Jobs (`export_jobs`)
- **Download Window**: Completed exports remain downloadable for **24 hours** (`expiresAt`).
- **Cleanup**:
  - MongoDB TTL index on `expiresAt` (`expireAfterSeconds: 0`) removes expired metadata documents.
  - `exportScheduler` periodically deletes expired private storage files from disk before marking jobs `expired`.

## User Backups (`backups`)
- **Retention Window**: Manual/full user backups are retained for **30 days** (`expiresAt`).
- **Deletion**: Users may delete any backup immediately via `DELETE /api/v1/backups/:backupId`, which removes the private file from storage and sets `deletedAt` / `status: 'deleted'`.
- **Expired Backups**: MongoDB TTL index on `expiresAt` automatically cleans up expired backup metadata.
