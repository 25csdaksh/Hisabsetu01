import { Router } from 'express';
import multer from 'multer';
import { MAX_ATTACHMENT_SIZE_BYTES } from '@hisabsetu/constants';
import {
  confirmReceiptSchema,
  processReceiptSchema,
  reviewReceiptSchema,
} from '@hisabsetu/validation';
import { receiptController } from '../controllers/receiptAndAttachment.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_SIZE_BYTES },
});

const router = Router();
router.use(requireAuth);

router.post('/upload', upload.single('file'), asyncHandler(receiptController.upload));
router.get('/', asyncHandler(receiptController.list));
router.get('/:receiptId', asyncHandler(receiptController.getById));
router.post(
  '/:receiptId/process',
  validateBody(processReceiptSchema),
  asyncHandler(receiptController.process)
);
router.patch(
  '/:receiptId/review',
  validateBody(reviewReceiptSchema),
  asyncHandler(receiptController.review)
);
router.post(
  '/:receiptId/confirm',
  validateBody(confirmReceiptSchema),
  asyncHandler(receiptController.confirm)
);
router.post('/:receiptId/cancel', asyncHandler(receiptController.cancel));
router.delete('/:receiptId', asyncHandler(receiptController.remove));

export const receiptRoutes = router;
