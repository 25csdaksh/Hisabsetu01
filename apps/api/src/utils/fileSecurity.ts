import path from 'node:path';
import { ALLOWED_ATTACHMENT_MIME_TYPES, MAX_ATTACHMENT_SIZE_BYTES } from '@hisabsetu/constants';
import { BadRequestError } from './errors.js';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName || 'upload');
  return base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'upload';
}

export function detectMagicMimeType(buffer: Buffer): string | null {
  if (buffer.length < 4) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return 'image/jpeg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  // PDF: %PDF
  if (buffer.subarray(0, 4).toString('ascii') === '%PDF') {
    return 'application/pdf';
  }

  return null;
}

export function validateUploadedFile(params: {
  buffer: Buffer;
  declaredMimeType: string;
  originalName: string;
  sizeBytes: number;
}): { verifiedMimeType: string; extension: string; sanitizedName: string } {
  if (!params.buffer || params.buffer.length === 0) {
    throw new BadRequestError('Uploaded file is empty');
  }

  if (params.sizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new BadRequestError(
      `File size exceeds maximum limit of ${Math.round(MAX_ATTACHMENT_SIZE_BYTES / (1024 * 1024))} MB`
    );
  }

  const normalizedDeclared = params.declaredMimeType.toLowerCase();
  if (
    !ALLOWED_ATTACHMENT_MIME_TYPES.includes(
      normalizedDeclared as (typeof ALLOWED_ATTACHMENT_MIME_TYPES)[number]
    )
  ) {
    throw new BadRequestError('Unsupported file format. Allowed: JPG, JPEG, PNG, WEBP, PDF');
  }

  const detected = detectMagicMimeType(params.buffer);
  if (!detected) {
    throw new BadRequestError('Invalid or unrecognized file signature');
  }

  const declaredCanonical = normalizedDeclared === 'image/jpg' ? 'image/jpeg' : normalizedDeclared;
  if (detected !== declaredCanonical) {
    throw new BadRequestError(
      'File signature does not match declared MIME type (possible spoofed file)'
    );
  }

  return {
    verifiedMimeType: detected,
    extension: EXTENSION_BY_MIME[detected] ?? 'bin',
    sanitizedName: sanitizeFileName(params.originalName),
  };
}
