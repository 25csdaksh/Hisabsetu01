# Privacy & Security Settings

## Password Management
- `POST /api/v1/settings/change-password` requires the current password, enforces strong password policy via Zod, hashes with Argon2id (`hashPassword`), revokes all other active sessions, records a `SecurityEvent`, and sends an in-app `security_alert`.

## Session & Security Activity
- Reuses Phase 2 `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`, and `POST /api/v1/auth/logout-all`.
- `GET /api/v1/settings` returns sanitized `activeSessions` and `recentSecurityEvents` (never exposing JWTs, refresh token hashes, password hashes, or OTP hashes).

## Notification Security Policy
- Quiet hours and channel toggles are persisted via `notificationService.updatePreferences`.
- Security-critical alerts (`securityAlerts`) remain enforced and cannot be silently disabled.
