import { Router } from 'express';
import { dashboardQuerySchema, walletAnalyticsQuerySchema } from '@hisabsetu/validation';
import { dashboardController } from '../controllers/dashboardAndReport.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateQuery } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.get('/overview', asyncHandler(dashboardController.overview));
router.get(
  '/expense-trend',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.expenseTrend)
);
router.get(
  '/category-breakdown',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.categoryBreakdown)
);
router.get(
  '/wallet-overview',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.walletOverview)
);
router.get(
  '/wallet-analytics',
  validateQuery(walletAnalyticsQuerySchema),
  asyncHandler(dashboardController.walletAnalytics)
);
router.get(
  '/payment-breakdown',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.paymentBreakdown)
);
router.get(
  '/recent-transactions',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.recentTransactions)
);
router.get(
  '/top-categories',
  validateQuery(dashboardQuerySchema),
  asyncHandler(dashboardController.topCategories)
);
router.get('/group-activity', asyncHandler(dashboardController.groupActivity));
router.get('/group-analytics', asyncHandler(dashboardController.groupAnalytics));

export const dashboardRoutes = router;
