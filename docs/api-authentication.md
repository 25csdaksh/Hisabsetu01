# HisabSetu — Authentication API Reference

Base URL: `/api/v1/auth`

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| `POST` | `/register` | Public | Register user, create profile, send 6-digit OTP via Brevo |
| `POST` | `/verify-email` | Public | Verify 6-digit email OTP |
| `POST` | `/resend-verification` | Public | Resend verification OTP (60s cooldown, max 5 resends) |
| `POST` | `/login` | Public | Authenticate user, create session, set refresh cookie / return mobile token |
| `POST` | `/refresh` | Cookie / Body | Rotate refresh token and issue new access token |
| `POST` | `/logout` | Optional | Revoke current session and clear refresh cookie |
| `POST` | `/logout-all` | Bearer | Revoke all active sessions for the authenticated user |
| `POST` | `/forgot-password` | Public | Send 15-minute password reset link via Brevo (generic response) |
| `POST` | `/reset-password` | Public | Reset password using token, revoke all active sessions |
| `GET` | `/me` | Bearer | Get authenticated user profile |
| `GET` | `/sessions` | Bearer | List active non-expired sessions for the current user |
| `DELETE` | `/sessions/:id` | Bearer | Revoke a specific owned session |

## Standard Response Envelope
```json
{
  "success": true,
  "message": "Operation completed successfully",
  "data": {}
}
```
