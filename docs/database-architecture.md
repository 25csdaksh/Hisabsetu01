# HisabSetu — Database Architecture

## Connection & Lifecycle
- **Driver / ODM**: MongoDB with Mongoose (`strictQuery: true`).
- **Pooling**: `maxPoolSize: 10`, `minPoolSize: 2`, `serverSelectionTimeoutMS: 5000`, `socketTimeoutMS: 45000`.
- **Single-Connection Guard**: `connectDatabase()` caches the in-flight `connectionPromise` and checks `mongoose.connection.readyState` to prevent duplicate connections.
- **Transaction Support**: `runWithTransaction()` detects replica set / `mongos` topology at startup via `hello` command. On replica sets (e.g. MongoDB Atlas), multi-document operations run inside a Mongoose ClientSession transaction; on standalone local MongoDB, atomic document operations are used without silently faking transactions.

## Core Phase 2 Collections
| Collection | Model | Purpose | Key Indexes |
|---|---|---|---|
| `users` | `UserModel` | Core identity & auth state (`passwordHash` is `select: false`) | `normalizedEmail` (unique), `accountStatus` |
| `user_profiles` | `UserProfileModel` | Language (`en`), currency (`INR`), timezone (`Asia/Kolkata`), preferences | `userId` (unique) |
| `sessions` | `SessionModel` | Multi-device refresh token hashes & token family tracking | `userId + revokedAt`, `refreshTokenHash` (unique), `tokenFamilyId`, `expiresAt` (TTL) |
| `email_otps` | `EmailOtpModel` | Hashed 6-digit OTPs, attempt & resend tracking | `email + purpose + createdAt`, `expiresAt` (TTL) |
| `password_reset_tokens` | `PasswordResetTokenModel` | Hashed single-use password reset tokens | `tokenHash` (unique), `expiresAt` (TTL) |
| `security_events` | `SecurityEventModel` | Auth & suspicious event trail | `userId + createdAt`, `eventType` |
| `audit_logs` | `AuditLogModel` | Critical account & financial action audit log | `userId + createdAt`, `action` |
