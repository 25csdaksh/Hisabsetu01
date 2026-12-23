import express, { Router } from 'express';
import {
  backupListQuerySchema,
  createBackupSchema,
  restoreConfirmSchema,
  restorePayloadSchema,
} from '@hisabsetu/validation';
import { backupController } from '../controllers/exportAndBackup.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';

export const backupRoutes = Router();
const largeJson = express.json({ limit: '10mb' });

backupRoutes.use(requireAuth);

backupRoutes.post('/', validateBody(createBackupSchema), backupController.create);
backupRoutes.get('/', validateQuery(backupListQuerySchema), backupController.list);
backupRoutes.post(
  '/restore/preview',
  largeJson,
  validateBody(restorePayloadSchema),
  backupController.previewRestore
);
backupRoutes.post(
  '/restore/confirm',
  largeJson,
  validateBody(restoreConfirmSchema),
  backupController.confirmRestore
);
backupRoutes.get('/:backupId', backupController.getOne);
backupRoutes.post('/:backupId/verify', backupController.verify);
backupRoutes.get('/:backupId/download', backupController.download);
backupRoutes.delete('/:backupId', backupController.remove);
