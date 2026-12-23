import { Router } from 'express';
import multer from 'multer';
import { MAX_ATTACHMENT_SIZE_BYTES } from '@hisabsetu/constants';
import { attachmentController } from '../controllers/receiptAndAttachment.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_ATTACHMENT_SIZE_BYTES },
});

const router = Router();

// Signed download uses HMAC token + expiry verification
router.get('/:attachmentId/file', asyncHandler(attachmentController.downloadSigned));

router.post(
  '/upload',
  requireAuth,
  upload.single('file'),
  asyncHandler(attachmentController.upload)
);
router.get('/:attachmentId', requireAuth, asyncHandler(attachmentController.getById));
router.delete('/:attachmentId', requireAuth, asyncHandler(attachmentController.remove));

export const attachmentRoutes = router;

export const transactionAttachmentRoutes = Router();
transactionAttachmentRoutes.use(requireAuth);
transactionAttachmentRoutes.get(
  '/:transactionType/:transactionId/attachments',
  asyncHandler(attachmentController.listForTransaction)
);
