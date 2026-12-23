# Backup Security

## Encryption at Rest
- **Algorithm**: Authenticated encryption using **AES-256-GCM** (`encryptionVersion: 'aes-256-gcm-v1'`).
- **Key Management**: Derived from `env.BACKUP_ENCRYPTION_KEY` (kept outside the repository and database documents). When `BACKUP_ENCRYPTION_KEY` is not configured in local development, `encryptionVersion` is explicitly recorded as `'none'` (never falsely claimed as encrypted).
- **Payload Format**: `[12-byte random IV][16-byte GCM Auth Tag][ciphertext]`. Any bit-flip or tampering fails GCM authentication on verify/download.

## Integrity & Access Control
- Every stored backup and export records a **SHA-256** checksum (`sha256Buffer`).
- Checksums are verified before serving downloads (`BACKUP_INTEGRITY_FAILED` on mismatch).
- Private storage files use randomized tokens (`generateRandomToken(20)`) and path-traversal guards (`resolved.startsWith(root)`).
- Every endpoint enforces `requireAuth` and strict `userId` ownership filtering.
- Sensitive authentication secrets (`passwordHash`, `refreshTokenHash`, `otpHash`, `tokenHash`) are never included in backups or exports.
