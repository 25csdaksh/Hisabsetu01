import { Router } from 'express';
import { createWalletTransferSchema } from '@hisabsetu/validation';
import { walletTransferController } from '../controllers/finance.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.post(
  '/',
  validateBody(createWalletTransferSchema),
  asyncHandler(walletTransferController.create)
);
router.get('/', asyncHandler(walletTransferController.list));
router.get('/:id', asyncHandler(walletTransferController.getById));

export const walletTransferRoutes = router;
