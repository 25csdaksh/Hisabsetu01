import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { passwordSchema } from '@hisabsetu/validation';
import { env } from '../src/config/env.js';
import { normalizeEmail } from '../src/services/auth.service.js';
import { generateNumericOtp, sha256 } from '../src/utils/crypto.js';
import {
  hashPassword,
  signAccessToken,
  verifyAccessToken,
  verifyPassword,
} from '../src/utils/jwt.js';

describe('Auth unit tests', () => {
  it('hashes and verifies passwords securely without plaintext storage', async () => {
    const raw = 'StrongPass@2026';
    const hash = await hashPassword(raw);
    expect(hash).not.toBe(raw);
    expect(hash.startsWith('$2')).toBe(true);
    expect(await verifyPassword(raw, hash)).toBe(true);
    expect(await verifyPassword('WrongPass@2026', hash)).toBe(false);
  });

  it('signs and verifies JWT access tokens and rejects expired tokens', () => {
    const { token, expiresInSeconds } = signAccessToken({
      sub: 'user-123',
      role: 'user',
      sid: 'session-456',
    });
    expect(expiresInSeconds).toBeGreaterThan(0);

    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe('user-123');
    expect(decoded.sid).toBe('session-456');
    expect(decoded.role).toBe('user');

    const expiredToken = jwt.sign(
      { role: 'user', sid: 'session-456' },
      env.JWT_ACCESS_SECRET,
      {
        subject: 'user-123',
        issuer: env.JWT_ISSUER,
        audience: env.JWT_AUDIENCE,
        expiresIn: -10,
      }
    );
    expect(() => verifyAccessToken(expiredToken)).toThrow('Invalid or expired access token');
  });

  it('generates 6-digit OTPs, hashes deterministically, and normalizes emails', () => {
    const otp = generateNumericOtp(6);
    expect(otp).toMatch(/^\d{6}$/);
    expect(sha256(otp)).toHaveLength(64);
    expect(sha256(otp)).toBe(sha256(otp));
    expect(normalizeEmail('  Aarav.Patel@Example.COM  ')).toBe('aarav.patel@example.com');
  });

  it('enforces shared password policy', () => {
    expect(passwordSchema.safeParse('StrongPass@2026').success).toBe(true);
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('Password@123').success).toBe(false); // weak common password
  });
});
