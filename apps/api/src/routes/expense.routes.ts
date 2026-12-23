import { Router } from 'express';
import {
  createExpenseSchema,
  expenseQuerySchema,
  updateExpenseSchema,
} from '@hisabsetu/validation';
import { expenseController } from '../controllers/finance.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();

router.use(requireAuth);

router.post('/', validateBody(createExpenseSchema), asyncHandler(expenseController.create));
router.get('/', validateQuery(expenseQuerySchema), asyncHandler(expenseController.list));
router.get('/:id', asyncHandler(expenseController.getById));
router.patch('/:id', validateBody(updateExpenseSchema), asyncHandler(expenseController.update));
router.delete('/:id', asyncHandler(expenseController.remove));

export const expenseRoutes = router;
