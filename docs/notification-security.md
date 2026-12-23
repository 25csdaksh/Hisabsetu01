# HisabSetu — Notification Security

- Every notification, reminder, preference, and device-token endpoint derives `userId` from `req.auth.userId` (never from request bodies).
- Cross-user notification reads/deletes, reminder edits/cancellations, and device revocations are rejected with `404`.
- Push notification payloads for `security_alert` avoid exposing sensitive account details on lock screens.
- `securityAlerts` cannot be silently disabled via `/api/v1/notification-preferences`.
