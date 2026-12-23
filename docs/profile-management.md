# Profile Management

## Editable Fields
- `fullName` (2–100 characters)
- `phoneNumber` (optional, nullable)
- `avatarUrl` / `profileImage` (optional, nullable)
- `email` (via verified email-change flow)

## Verified Email Change Flow
1. User submits `newEmail` and `currentPassword` to `POST /api/v1/settings/email-change/request`.
2. Backend verifies `currentPassword`, checks `normalizedEmail` uniqueness, invalidates prior unconsumed `change_email` OTPs, stores `hmacOtp`, and sends OTP via Brevo.
3. User submits `newEmail` and `otp` to `POST /api/v1/settings/email-change/verify`.
4. Inside `runWithTransaction`, backend updates `email`, `normalizedEmail`, `isEmailVerified: true`, consumes the OTP, revokes other active sessions, records a `SecurityEvent`, and dispatches a `security_alert` notification.
