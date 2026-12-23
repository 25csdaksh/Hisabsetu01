import { Router } from 'express';
import { createWalletSchema, updateWalletSchema } from '@hisabsetu/validation';
import { walletController } from '../controllers/finance.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.post('/', validateBody(createWalletSchema), asyncHandler(walletController.create));
router.get('/', asyncHandler(walletController.list));
router.get('/:id', asyncHandler(walletController.getById));
router.patch('/:id', validateBody(updateWalletSchema), asyncHandler(walletController.update));
router.patch('/:id/archive', asyncHandler(walletController.archive));
router.patch('/:id/restore', asyncHandler(walletController.restore));
router.patch('/:id/default', asyncHandler(walletController.setDefault));
router.delete('/:id', asyncHandler(walletController.remove));

export const walletRoutes = router;
