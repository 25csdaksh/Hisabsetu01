import { Router } from 'express';
import { reportQuerySchema } from '@hisabsetu/validation';
import { reportController } from '../controllers/dashboardAndReport.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.get('/', validateQuery(reportQuerySchema), asyncHandler(reportController.generate));

export const reportRoutes = router;
