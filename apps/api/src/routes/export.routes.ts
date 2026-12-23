import { Router } from 'express';
import { createExportSchema, exportListQuerySchema } from '@hisabsetu/validation';
import { exportController } from '../controllers/exportAndBackup.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';

export const exportRoutes = Router();

exportRoutes.use(requireAuth);

exportRoutes.post('/', validateBody(createExportSchema), exportController.create);
exportRoutes.get('/', validateQuery(exportListQuerySchema), exportController.list);
exportRoutes.get('/:exportId', exportController.getOne);
exportRoutes.post('/:exportId/cancel', exportController.cancel);
exportRoutes.get('/:exportId/download', exportController.download);
