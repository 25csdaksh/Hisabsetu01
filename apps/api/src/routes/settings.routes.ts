import { Router } from 'express';
import {
  changePasswordSchema,
  deactivateAccountSchema,
  deleteAccountSchema,
  requestEmailChangeSchema,
  updateAppearanceSchema,
  updateCurrencySchema,
  updateLocaleSchema,
  updateNotificationPreferencesSchema,
  updatePreferencesSchema,
  updateProfileSettingsSchema,
  verifyEmailChangeSchema,
} from '@hisabsetu/validation';
import { settingsController } from '../controllers/settings.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { strictOtpRateLimiter } from '../middleware/rateLimiter.js';
import { validateBody } from '../middleware/validate.js';

export const settingsRoutes = Router();

settingsRoutes.use(requireAuth);

settingsRoutes.get('/', settingsController.getSettings);
settingsRoutes.patch(
  '/profile',
  validateBody(updateProfileSettingsSchema),
  settingsController.updateProfile
);
settingsRoutes.post(
  '/email-change/request',
  strictOtpRateLimiter,
  validateBody(requestEmailChangeSchema),
  settingsController.requestEmailChange
);
settingsRoutes.post(
  '/email-change/verify',
  strictOtpRateLimiter,
  validateBody(verifyEmailChangeSchema),
  settingsController.verifyEmailChange
);
settingsRoutes.patch(
  '/appearance',
  validateBody(updateAppearanceSchema),
  settingsController.updateAppearance
);
settingsRoutes.patch(
  '/locale',
  validateBody(updateLocaleSchema),
  settingsController.updateLocale
);
settingsRoutes.patch(
  '/currency',
  validateBody(updateCurrencySchema),
  settingsController.updateCurrency
);
settingsRoutes.patch(
  '/preferences',
  validateBody(updatePreferencesSchema),
  settingsController.updatePreferences
);
settingsRoutes.patch(
  '/notifications',
  validateBody(updateNotificationPreferencesSchema),
  settingsController.updateNotifications
);
settingsRoutes.post(
  '/change-password',
  validateBody(changePasswordSchema),
  settingsController.changePassword
);
settingsRoutes.post(
  '/deactivate',
  validateBody(deactivateAccountSchema),
  settingsController.deactivateAccount
);
settingsRoutes.post(
  '/delete-account',
  validateBody(deleteAccountSchema),
  settingsController.deleteAccount
);
