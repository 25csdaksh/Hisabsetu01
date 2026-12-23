import { Router } from 'express';
import { createCategorySchema } from '@hisabsetu/validation';
import { categoryController, transactionController } from '../controllers/finance.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const categoryRoutes = Router();
categoryRoutes.use(requireAuth);
categoryRoutes.get('/', asyncHandler(categoryController.list));
categoryRoutes.post('/', validateBody(createCategorySchema), asyncHandler(categoryController.create));

export const transactionRoutes = Router();
transactionRoutes.use(requireAuth);
transactionRoutes.get('/', asyncHandler(transactionController.list));
