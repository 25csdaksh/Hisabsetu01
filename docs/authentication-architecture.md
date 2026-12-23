# HisabSetu — Authentication Architecture

## Lifecycle Overview
1. **Registration (`POST /api/v1/auth/register`)**:
   - Validates input with `@hisabsetu/validation` (`registerSchema`).
   - Normalizes email (`trim().toLowerCase()`).
   - Hashes password with `bcryptjs` (12 rounds).
   - Creates `User` (`isEmailVerified: false`), `UserProfile`, `EmailOtp` (SHA-256 hash of 6-digit CSPRNG OTP, 5-minute expiry), and `AuditLog` inside a transaction when supported.
   - Sends verification OTP via Brevo (`emailService.sendVerificationOtp`).
2. **Email Verification (`POST /api/v1/auth/verify-email`)**:
   - Enforces max 5 attempts, expiry check, and single-use `consumedAt` stamp.
   - Marks `isEmailVerified = true` and sends welcome email.
3. **Login (`POST /api/v1/auth/login`)**:
   - Enforces account status (`active`), account lockout (5 failed attempts -> 15 min lock), and email verification (`EMAIL_NOT_VERIFIED` 403 if unverified).
   - Issues short-lived JWT Access Token (`15m`, HS256, `iss` + `aud` + `sub` + `sid`) and 48-byte CSPRNG Refresh Token.
   - Stores only `sha256(refreshToken)` in `sessions` with a `tokenFamilyId`.
4. **Refresh Token Rotation & Reuse Detection (`POST /api/v1/auth/refresh`)**:
   - Atomically rotates `refreshTokenHash` using `findOneAndUpdate({ _id, refreshTokenHash, revokedAt: { $exists: false } })` to eliminate concurrent refresh races.
   - If a revoked refresh token is presented, revokes the entire `tokenFamilyId` and logs a `refresh_reuse_detected` security event.
5. **Client Token Storage**:
   - **Web**: Access token in memory only; refresh token in `HttpOnly`, `SameSite=Lax` (`Strict` in prod), `Secure` (in prod) cookie scoped to `/api/v1/auth`.
   - **Mobile**: Access token in memory; refresh token in `expo-secure-store` (Keychain/Keystore), never `AsyncStorage`.
