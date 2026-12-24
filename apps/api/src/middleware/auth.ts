import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { SessionModel } from '../models/Session.js';
import { UserModel } from '../models/User.js';
import { ForbiddenError, UnauthorizedError } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export interface AuthContext {
  userId: string;
  role: 'user' | 'admin';
  sessionId: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    auth?: AuthContext;
  }
}

interface CachedAuthEntry {
  role: 'user' | 'admin';
  expiresAtMs: number;
}

const AUTH_CACHE_TTL_MS = 15_000;
const AUTH_CACHE_MAX_ENTRIES = 5_000;
const authCache = new Map<string, CachedAuthEntry>();
let authCacheEnabled = env.NODE_ENV !== 'test';

export function setAuthCacheEnabledForTests(enabled: boolean): void {
  authCacheEnabled = enabled;
  if (!enabled) {
    authCache.clear();
  }
}

export function getAuthCacheSizeForTests(): number {
  return authCache.size;
}

export function invalidateAuthCache(userId: string, sessionId?: string): void {
  if (sessionId) {
    authCache.delete(`${userId}:${sessionId}`);
    return;
  }
  const prefix = `${userId}:`;
  for (const key of authCache.keys()) {
    if (key.startsWith(prefix)) {
      authCache.delete(key);
    }
  }
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      throw new UnauthorizedError('Missing or invalid Authorization header');
    }

    const token = header.slice(7).trim();
    if (!token) {
      throw new UnauthorizedError('Missing access token');
    }

    const payload = verifyAccessToken(token);
    const cacheKey = `${payload.sub}:${payload.sid}`;

    if (authCacheEnabled) {
      const cached = authCache.get(cacheKey);
      if (cached && cached.expiresAtMs > Date.now()) {
        req.auth = {
          userId: payload.sub,
          role: cached.role,
          sessionId: payload.sid,
        };
        return next();
      }
    }

    const [user, session] = await Promise.all([
      UserModel.findById(payload.sub).select('accountStatus role isEmailVerified').lean(),
      SessionModel.findOne({
        _id: payload.sid,
        userId: payload.sub,
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      })
        .select('_id')
        .lean(),
    ]);

    if (!user || user.accountStatus !== 'active') {
      authCache.delete(cacheKey);
      throw new UnauthorizedError('Account is inactive or not found');
    }

    if (!session) {
      authCache.delete(cacheKey);
      throw new UnauthorizedError('Session has been revoked or expired');
    }

    if (authCacheEnabled) {
      if (authCache.size >= AUTH_CACHE_MAX_ENTRIES) {
        const firstKey = authCache.keys().next().value;
        if (firstKey) authCache.delete(firstKey);
      }
      authCache.set(cacheKey, {
        role: user.role,
        expiresAtMs: Date.now() + AUTH_CACHE_TTL_MS,
      });
    }

    req.auth = {
      userId: payload.sub,
      role: user.role,
      sessionId: payload.sid,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...roles: Array<'user' | 'admin'>) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new UnauthorizedError());
    }
    if (!roles.includes(req.auth.role)) {
      return next(new ForbiddenError('Insufficient permissions'));
    }
    next();
  };
}
