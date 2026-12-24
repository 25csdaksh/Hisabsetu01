import { Router } from 'express';
import { groupController } from '../controllers/group.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { strictOtpRateLimiter } from '../middleware/rateLimiter.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);

router.get('/pending', asyncHandler(groupController.listMyPendingInvitations));
router.post(
  '/id/:invitationId/accept',
  strictOtpRateLimiter,
  asyncHandler(groupController.acceptInvitationById)
);
router.post(
  '/id/:invitationId/decline',
  strictOtpRateLimiter,
  asyncHandler(groupController.rejectInvitationById)
);
router.post('/:token/accept', strictOtpRateLimiter, asyncHandler(groupController.acceptInvitation));
router.post('/:token/reject', strictOtpRateLimiter, asyncHandler(groupController.rejectInvitation));

export const invitationRoutes = router;
