# HisabSetu — Security Decisions

1. **No Plaintext Secrets in DB**: Passwords use `bcryptjs` (12 rounds); OTPs, refresh tokens, and password reset tokens are hashed with `SHA-256` before persistence.
2. **Never Trust Client `userId`**: All protected endpoints derive `userId` and `sessionId` exclusively from verified JWT claims and active session checks (`requireAuth`).
3. **Enumeration Resistance**: `login` returns generic `Invalid email or password`; `forgot-password` and `resend-verification` return generic success responses for unknown emails.
4. **Refresh Token Reuse Detection**: Presenting an already-rotated or revoked refresh token immediately revokes the entire `tokenFamilyId` and records a `refresh_reuse_detected` security event.
5. **Web & Mobile Token Isolation**: Web never stores refresh tokens in `localStorage` (uses `HttpOnly` cookie); Mobile stores refresh tokens in `expo-secure-store` (Keychain/Keystore), never `AsyncStorage`.
6. **Startup Fail-Fast**: API validates environment variables with Zod at boot and refuses to start with `dev-` JWT secrets in `NODE_ENV=production`.
