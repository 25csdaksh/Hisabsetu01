# HisabSetu — File Storage Security

- **Magic-Byte Validation** (`apps/api/src/utils/fileSecurity.ts`): Verifies JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), WEBP (`RIFF...WEBP`), and PDF (`%PDF`) headers; rejects spoofed extensions/MIME types.
- **Private Storage**: Files are stored outside public web roots with randomized keys (`<userId>/<40-hex>.<ext>`), and path traversal is blocked.
- **Signed Short-Lived URLs**: `storageService.buildSignedDownloadUrl()` generates 10-minute HMAC-SHA256 signed URLs; downloads set `X-Content-Type-Options: nosniff` and re-verify ownership/group membership.
