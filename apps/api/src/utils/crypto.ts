import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function sha256(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

/**
 * Computes a keyed HMAC-SHA256 for short-numeric OTPs, binding the OTP
 * to the normalized email and server secret to prevent offline brute-force.
 */
export function hmacOtp(otp: string, normalizedEmail: string): string {
  return crypto
    .createHmac('sha256', env.OTP_HMAC_SECRET)
    .update(`${normalizedEmail}:${otp}`)
    .digest('hex');
}

export function constantTimeEqual(hexA: string, hexB: string): boolean {
  const bufA = Buffer.from(hexA, 'utf8');
  const bufB = Buffer.from(hexB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const min = 10 ** (digits - 1);
  return String(crypto.randomInt(min, max));
}
