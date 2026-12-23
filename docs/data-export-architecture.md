# Data Export Architecture

## Overview
HisabSetu Phase 8 provides asynchronous, user-scoped financial data exports in **CSV**, **JSON**, and **ZIP** formats.

## Pipeline & Job Lifecycle
1. **Request (`POST /api/v1/exports`)**:
   - Validated with `@hisabsetu/validation` (`createExportSchema`).
   - Supports `idempotencyKey` (partial unique index `{ userId, idempotencyKey }` on `ExportJobModel`).
   - Persists a `queued` job in MongoDB (`export_jobs` collection) and triggers immediate background processing.
2. **Atomic Job Claiming (`claimAndProcessNextExportJob`)**:
   - Uses `findOneAndUpdate` with `status: 'queued'` (or stale `processing` lock > 5 minutes) to prevent duplicate execution across workers.
   - Retries transient errors up to `maxAttempts = 3` with exponential backoff (`nextAttemptAt`).
3. **Bounded-Memory Gathering (`gatherUserExportData`)**:
   - Uses Mongoose `.lean().cursor()` for expense and group-expense collections.
   - Strictly scoped to `req.auth.userId` and active `GroupMemberModel` memberships.
   - Respects the user's IANA timezone (`Asia/Kolkata` default) via `getPeriodBounds`.
4. **Notification & Expiry**:
   - Emits an in-app notification (`account_notice`) when completed.
   - Export files expire automatically after **24 hours** (`expiresAt` TTL index + scheduler cleanup).

## Security Boundaries
- Never exports `passwordHash`, `refreshTokenHash`, `otpHash`, `tokenHash`, `storageKey`, or signed URLs.
- All endpoints enforce `requireAuth` and `userId` ownership checks.
