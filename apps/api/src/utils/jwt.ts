import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { UnauthorizedError } from './errors.js';
import { generateRandomToken } from './crypto.js';

const BCRYPT_ROUNDS = 12;

export interface AccessTokenPayload {
  sub: string;
  role: 'user' | 'admin';
  sid: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function parseDurationMs(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) return 15 * 60 * 1000;
  const value = Number(match[1]);
  const unit = match[2];
  switch (unit) {
    case 's':
      return value * 1000;
    case 'm':
      return value * 60 * 1000;
    case 'h':
      return value * 60 * 60 * 1000;
    case 'd':
      return value * 24 * 60 * 60 * 1000;
    default:
      return 15 * 60 * 1000;
  }
}

export function signAccessToken(payload: AccessTokenPayload): {
  token: string;
  expiresInSeconds: number;
} {
  const expiresInMs = parseDurationMs(env.JWT_ACCESS_EXPIRES_IN);
  const expiresInSeconds = Math.floor(expiresInMs / 1000);
  const token = jwt.sign(
    { role: payload.role, sid: payload.sid },
    env.JWT_ACCESS_SECRET,
    {
      subject: payload.userIdCompat ?? payload.sub,
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      expiresIn: expiresInSeconds,
    } as jwt.SignOptions
  );
  return { token, expiresInSeconds };
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  try {
    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    }) as jwt.JwtPayload;

    if (!decoded.sub || typeof decoded.sid !== 'string') {
      throw new UnauthorizedError('Invalid access token claims');
    }

    return {
      sub: decoded.sub,
      role: decoded.role === 'admin' ? 'admin' : 'user',
      sid: decoded.sid,
    };
  } catch (err) {
    if (err instanceof UnauthorizedError) throw err;
    throw new UnauthorizedError('Invalid or expired access token');
  }
}

export function generateRefreshToken(): string {
  return generateRandomToken(48);
}

// Type guard helper
declare module './jwt.js' {
  interface AccessTokenPayload {
    userIdCompat?: string;
  }
}
