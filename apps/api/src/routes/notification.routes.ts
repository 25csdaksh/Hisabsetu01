import { Router } from 'express';
import { notificationQuerySchema } from '@hisabsetu/validation';
import { notificationController } from '../controllers/notificationAndReminder.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);

router.get('/', validateQuery(notificationQuerySchema), asyncHandler(notificationController.list));
router.get('/unread-count', asyncHandler(notificationController.unreadCount));
router.patch('/read-all', asyncHandler(notificationController.markAllAsRead));
router.patch('/:notificationId/read', asyncHandler(notificationController.markAsRead));
router.delete('/read', asyncHandler(notificationController.clearRead));
router.delete('/:notificationId', asyncHandler(notificationController.remove));

export const notificationRoutes = router;
