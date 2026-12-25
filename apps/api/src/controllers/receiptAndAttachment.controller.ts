import type { Request, Response } from 'express';
import type { OcrLanguage } from '@hisabsetu/constants';
import { attachmentService } from '../services/attachment.service.js';
import { receiptService } from '../services/receipt.service.js';
import { BadRequestError, UnauthorizedError } from '../utils/errors.js';

function getUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export const receiptController = {
  async upload(req: Request, res: Response) {
    if (!req.file) throw new BadRequestError('Receipt file is required');
    const lang =
      typeof req.body?.language === 'string' ? (req.body.language as OcrLanguage) : 'eng';
    const receipt = await receiptService.uploadReceipt(getUserId(req), req.file, lang);
    res.status(201).json({ success: true, message: 'Receipt uploaded', data: { receipt } });
  },

  async list(req: Request, res: Response) {
    const receipts = await receiptService.listReceipts(getUserId(req));
    res.status(200).json({ success: true, data: { receipts } });
  },

  async getById(req: Request, res: Response) {
    const receipt = await receiptService.getReceipt(getUserId(req), String(req.params.receiptId));
    res.status(200).json({ success: true, data: { receipt } });
  },

  async process(req: Request, res: Response) {
    const receipt = await receiptService.processReceipt(
      getUserId(req),
      String(req.params.receiptId),
      req.body.language
    );
    res.status(200).json({ success: true, message: 'Receipt processed', data: { receipt } });
  },

  async review(req: Request, res: Response) {
    const receipt = await receiptService.reviewReceipt(
      getUserId(req),
      String(req.params.receiptId),
      req.body
    );
    res.status(200).json({ success: true, message: 'Receipt review saved', data: { receipt } });
  },

  async confirm(req: Request, res: Response) {
    const result = await receiptService.confirmReceipt(
      getUserId(req),
      String(req.params.receiptId),
      req.body
    );
    res.status(201).json({ success: true, message: 'Expense created from receipt', data: result });
  },

  async cancel(req: Request, res: Response) {
    const receipt = await receiptService.cancelReceipt(
      getUserId(req),
      String(req.params.receiptId)
    );
    res.status(200).json({ success: true, message: 'Receipt cancelled', data: { receipt } });
  },

  async remove(req: Request, res: Response) {
    await receiptService.deleteReceipt(getUserId(req), String(req.params.receiptId));
    res.status(200).json({ success: true, message: 'Receipt deleted', data: {} });
  },
};

export const attachmentController = {
  async upload(req: Request, res: Response) {
    if (!req.file) throw new BadRequestError('Attachment file is required');
    const transactionType =
      req.body?.transactionType === 'personal_expense' ||
      req.body?.transactionType === 'group_expense'
        ? req.body.transactionType
        : undefined;
    const transactionId =
      typeof req.body?.transactionId === 'string' ? req.body.transactionId : undefined;
    const groupId = typeof req.body?.groupId === 'string' ? req.body.groupId : undefined;

    const attachment = await attachmentService.uploadAttachment(getUserId(req), req.file, {
      transactionType,
      transactionId,
      groupId,
    });
    res.status(201).json({ success: true, message: 'Attachment uploaded', data: { attachment } });
  },

  async getById(req: Request, res: Response) {
    const attachment = await attachmentService.getAttachment(
      getUserId(req),
      String(req.params.attachmentId)
    );
    res.status(200).json({ success: true, data: { attachment } });
  },

  async listForTransaction(req: Request, res: Response) {
    const tType = String(req.params.transactionType);
    if (tType !== 'personal_expense' && tType !== 'group_expense') {
      throw new BadRequestError('Invalid transactionType');
    }
    const attachments = await attachmentService.listTransactionAttachments(
      getUserId(req),
      tType,
      String(req.params.transactionId)
    );
    res.status(200).json({ success: true, data: { attachments } });
  },

  async downloadSigned(req: Request, res: Response) {
    const uid = typeof req.query.uid === 'string' ? req.query.uid : '';
    const exp = typeof req.query.exp === 'string' ? Number(req.query.exp) : 0;
    const sig = typeof req.query.sig === 'string' ? req.query.sig : '';

    const file = await attachmentService.readSignedFile({
      attachmentId: String(req.params.attachmentId),
      uid,
      exp,
      sig,
    });

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.setHeader('Content-Disposition', `inline; filename="${file.originalName}"`);
    res.send(file.buffer);
  },

  async remove(req: Request, res: Response) {
    await attachmentService.deleteAttachment(getUserId(req), String(req.params.attachmentId));
    res.status(200).json({ success: true, message: 'Attachment deleted', data: {} });
  },
};
