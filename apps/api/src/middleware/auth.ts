import type { NextFunction, Request, Response } from 'express';
import { UserModel } from '../models/User.js';
import { SessionModel } from '../models/Session.js';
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
      throw new UnauthorizedError('Account is inactive or not found');
    }

    if (!session) {
      throw new UnauthorizedError('Session has been revoked or expired');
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
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(req.auth.role)) {
      next(new ForbiddenError('Insufficient permissions'));
      return;
    }
    next();
  };
}
