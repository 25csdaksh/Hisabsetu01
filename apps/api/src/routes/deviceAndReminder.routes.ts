import { Router } from 'express';
import {
  createReminderSchema,
  registerDeviceTokenSchema,
  updateNotificationPreferencesSchema,
  updateReminderSchema,
} from '@hisabsetu/validation';
import {
  deviceController,
  notificationController,
  reminderController,
} from '../controllers/notificationAndReminder.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const deviceRoutes = Router();
deviceRoutes.use(requireAuth);
deviceRoutes.post(
  '/push-token',
  validateBody(registerDeviceTokenSchema),
  asyncHandler(deviceController.registerToken)
);
deviceRoutes.get('/', asyncHandler(deviceController.list));
deviceRoutes.delete('/:deviceId', asyncHandler(deviceController.remove));

export const reminderRoutes = Router();
reminderRoutes.use(requireAuth);
reminderRoutes.post('/', validateBody(createReminderSchema), asyncHandler(reminderController.create));
reminderRoutes.get('/', asyncHandler(reminderController.list));
reminderRoutes.get('/:reminderId', asyncHandler(reminderController.getById));
reminderRoutes.patch(
  '/:reminderId',
  validateBody(updateReminderSchema),
  asyncHandler(reminderController.update)
);
reminderRoutes.post('/:reminderId/cancel', asyncHandler(reminderController.cancel));
reminderRoutes.post('/:reminderId/complete', asyncHandler(reminderController.complete));
reminderRoutes.delete('/:reminderId', asyncHandler(reminderController.remove));

export const notificationPreferenceRoutes = Router();
notificationPreferenceRoutes.use(requireAuth);
notificationPreferenceRoutes.get('/', asyncHandler(notificationController.getPreferences));
notificationPreferenceRoutes.patch(
  '/',
  validateBody(updateNotificationPreferencesSchema),
  asyncHandler(notificationController.updatePreferences)
);
