import type { Request, Response } from 'express';
import { env } from '../config/env.js';
import { authService, type RequestMeta } from '../services/auth.service.js';
import { UnauthorizedError } from '../utils/errors.js';
import { parseDurationMs } from '../utils/jwt.js';

export const REFRESH_COOKIE_NAME = 'hisabsetu_refresh_token';

function getRequestMeta(req: Request): RequestMeta {
  return {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
    deviceInfo: typeof req.headers['x-device-info'] === 'string' ? req.headers['x-device-info'] : undefined,
  };
}

function setRefreshCookie(res: Response, refreshToken: string, rememberDevice = true) {
  const maxAge = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN);
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/api/v1/auth',
    ...(rememberDevice ? { maxAge } : {}),
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

export function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: env.NODE_ENV === 'production' ? 'none' : 'lax',
    path: '/api/v1/auth',
    ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
  });
}

function isMobileClient(req: Request): boolean {
  return req.headers['x-client-type'] === 'mobile';
}

export const authController = {
  async register(req: Request, res: Response) {
    const result = await authService.register(req.body, getRequestMeta(req));
    res.status(201).json({
      success: true,
      message: 'Registration successful. Please verify your email using the OTP sent to your inbox.',
      data: result,
    });
  },

  async verifyEmail(req: Request, res: Response) {
    const result = await authService.verifyEmail(req.body, getRequestMeta(req));
    res.status(200).json({
      success: true,
      message: 'Email verified successfully',
      data: result,
    });
  },

  async resendVerification(req: Request, res: Response) {
    const result = await authService.resendVerification(req.body);
    res.status(200).json({
      success: true,
      message: 'If the account exists and is unverified, a verification code has been sent.',
      data: result,
    });
  },

  async login(req: Request, res: Response) {
    const result = await authService.login(req.body, getRequestMeta(req));
    setRefreshCookie(res, result.refreshToken, result.rememberDevice);

    res.status(200).json({
      success: true,
      message: 'Signed in successfully',
      data: {
        user: result.user,
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        ...(isMobileClient(req) ? { refreshToken: result.refreshToken } : {}),
      },
    });
  },

  async refresh(req: Request, res: Response) {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
    const token = cookieToken || bodyToken;

    if (!token) {
      throw new UnauthorizedError('Refresh token missing');
    }

    const result = await authService.refresh(token, getRequestMeta(req));
    setRefreshCookie(res, result.refreshToken, result.rememberDevice);

    res.status(200).json({
      success: true,
      message: 'Tokens refreshed successfully',
      data: {
        accessToken: result.accessToken,
        expiresIn: result.expiresIn,
        ...(isMobileClient(req) || bodyToken ? { refreshToken: result.refreshToken } : {}),
      },
    });
  },

  async logout(req: Request, res: Response) {
    const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
    const bodyToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;

    await authService.logout(
      {
        refreshToken: cookieToken || bodyToken,
        sessionId: req.auth?.sessionId,
        userId: req.auth?.userId,
      },
      getRequestMeta(req)
    );
    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      message: 'Signed out successfully',
      data: {},
    });
  },

  async logoutAll(req: Request, res: Response) {
    if (!req.auth) throw new UnauthorizedError();
    const result = await authService.logoutAll(req.auth.userId, getRequestMeta(req));
    clearRefreshCookie(res);

    res.status(200).json({
      success: true,
      message: 'Signed out from all devices',
      data: result,
    });
  },

  async forgotPassword(req: Request, res: Response) {
    await authService.forgotPassword(req.body, getRequestMeta(req));
    res.status(200).json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
      data: {},
    });
  },

  async resetPassword(req: Request, res: Response) {
    const result = await authService.resetPassword(req.body, getRequestMeta(req));
    clearRefreshCookie(res);
    res.status(200).json({
      success: true,
      message: 'Password has been reset successfully',
      data: result,
    });
  },

  async me(req: Request, res: Response) {
    if (!req.auth) throw new UnauthorizedError();
    const user = await authService.getMe(req.auth.userId);
    res.status(200).json({
      success: true,
      message: 'Current user retrieved',
      data: { user },
    });
  },

  async sessions(req: Request, res: Response) {
    if (!req.auth) throw new UnauthorizedError();
    const sessions = await authService.getSessions(req.auth.userId, req.auth.sessionId);
    res.status(200).json({
      success: true,
      message: 'Active sessions retrieved',
      data: { sessions },
    });
  },

  async revokeSession(req: Request, res: Response) {
    if (!req.auth) throw new UnauthorizedError();
    await authService.revokeSession(req.auth.userId, String(req.params.id), getRequestMeta(req));
    res.status(200).json({
      success: true,
      message: 'Session revoked successfully',
      data: {},
    });
  },
};
