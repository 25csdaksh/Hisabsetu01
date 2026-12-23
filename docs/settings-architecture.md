# Settings Architecture

## Overview
Phase 9 unifies user account, appearance, localization, currency, notification, security, data management, and account lifecycle controls under `/api/v1/settings`, backed by MongoDB (`UserModel`, `UserProfileModel`, `SessionModel`, `SecurityEventModel`, `EmailOtpModel`).

## API Surface
- `GET /api/v1/settings`: Returns `SettingsDTO` (`user`, `activeSessions`, `recentSecurityEvents`).
- `PATCH /api/v1/settings/profile`: Updates `fullName`, `phoneNumber`, `profileImage`.
- `POST /api/v1/settings/email-change/request` & `verify`: Password-gated Brevo OTP verification for email changes.
- `PATCH /api/v1/settings/appearance`: Persists `light` | `dark` | `system`.
- `PATCH /api/v1/settings/locale`: Persists `language` (`en` | `hi` | `gu`), IANA `timezone`, `dateFormat`, `timeFormat`, `firstDayOfWeek`.
- `PATCH /api/v1/settings/currency`: Updates `preferredCurrency` without altering stored amounts.
- `PATCH /api/v1/settings/preferences`: Unified preference update including `defaultWalletId`.
- `PATCH /api/v1/settings/notifications`: Delegates to Phase 7 `notificationService.updatePreferences`.
- `POST /api/v1/settings/change-password`: Verifies current password, re-hashes, revokes other active sessions, logs security event, and notifies user.
- `POST /api/v1/settings/deactivate` & `delete-account`: Re-authenticated account suspension and safe deletion.
