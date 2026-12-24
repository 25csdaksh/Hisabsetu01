import { Router, type NextFunction, type Request, type Response } from 'express';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendOtpSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@hisabsetu/validation';
import { authController } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { authRateLimiter, strictOtpRateLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

/**
 * Prevent browsers/proxies from caching or issuing conditional 304 responses
 * on sensitive authentication endpoints (/auth/me, /auth/refresh, /auth/sessions, etc.).
 */
function noStoreAuthHeaders(req: Request, res: Response, next: NextFunction): void {
  delete req.headers['if-none-match'];
  delete req.headers['if-modified-since'];

  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Authorization, Cookie');

  const originalSetHeader = res.setHeader.bind(res);
  res.setHeader = ((name: string, value: number | string | readonly string[]) => {
    if (name.toLowerCase() === 'etag') {
      return res;
    }
    return originalSetHeader(name, value);
  }) as typeof res.setHeader;

  next();
}

router.use(noStoreAuthHeaders);

router.post(
  '/register',
  authRateLimiter,
  validateBody(registerSchema),
  asyncHandler(authController.register)
);

router.post(
  '/verify-email',
  strictOtpRateLimiter,
  validateBody(verifyEmailSchema),
  asyncHandler(authController.verifyEmail)
);

router.post(
  '/resend-verification',
  strictOtpRateLimiter,
  validateBody(resendOtpSchema),
  asyncHandler(authController.resendVerification)
);

router.post(
  '/login',
  authRateLimiter,
  validateBody(loginSchema),
  asyncHandler(authController.login)
);

router.post('/refresh', authRateLimiter, asyncHandler(authController.refresh));

router.post('/logout', asyncHandler(authController.logout));

router.post('/logout-all', requireAuth, asyncHandler(authController.logoutAll));

router.post(
  '/forgot-password',
  strictOtpRateLimiter,
  validateBody(forgotPasswordSchema),
  asyncHandler(authController.forgotPassword)
);

router.post(
  '/reset-password',
  strictOtpRateLimiter,
  validateBody(resetPasswordSchema),
  asyncHandler(authController.resetPassword)
);

router.get('/me', requireAuth, asyncHandler(authController.me));
router.get('/sessions', requireAuth, asyncHandler(authController.sessions));
router.delete('/sessions/:id', requireAuth, asyncHandler(authController.revokeSession));

export const authRoutes = router;
