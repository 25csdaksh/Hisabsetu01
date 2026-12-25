import mongoose from 'mongoose';
import type { CurrencyCode, OcrLanguage, PaymentMethod } from '@hisabsetu/constants';
import type { ReceiptScanDTO } from '@hisabsetu/shared';
import { logger } from '../config/logger.js';
import { AttachmentModel, ReceiptScanModel, type IReceiptScan } from '../models/index.js';
import { BadRequestError, ConflictError, NotFoundError } from '../utils/errors.js';
import { validateUploadedFile } from '../utils/fileSecurity.js';
import { expenseService } from './expense.service.js';
import { notificationService } from './notification.service.js';
import { ocrService, parseReceiptText } from './ocr.service.js';
import { storageService } from './storage.service.js';

function toReceiptDTO(r: IReceiptScan): ReceiptScanDTO {
  const hasExtraction = r.status === 'completed' || r.status === 'confirmed';
  return {
    id: r._id.toString(),
    userId: r.userId.toString(),
    attachmentId: r.attachmentId.toString(),
    attachmentUrl: storageService.buildSignedDownloadUrl(
      r.attachmentId.toString(),
      r.userId.toString()
    ),
    status: r.status,
    ocrLanguage: r.ocrLanguage,
    originalFileName: r.originalFileMetadata.originalName,
    mimeType: r.originalFileMetadata.mimeType,
    sizeBytes: r.originalFileMetadata.sizeBytes,
    extractedData: hasExtraction
      ? {
          receiptId: r._id.toString(),
          merchantName: r.merchantName,
          totalAmountMinor: r.totalAmountMinor,
          subtotalMinor: r.subtotalMinor,
          taxAmountMinor: r.taxAmountMinor,
          discountMinor: r.discountMinor,
          date: r.extractedDate,
          time: r.extractedTime,
          paymentMethod: r.paymentMethod,
          invoiceNumber: r.invoiceNumber,
          currency: r.currency,
          lineItems: r.lineItems,
          suggestedCategory: r.suggestedCategory,
          rawText: r.rawText ?? '',
          confidence: r.confidence,
          requiresManualVerification: r.requiresManualVerification,
          fieldConfidences: r.fieldConfidences ?? {},
          isPossibleDuplicate: r.isPossibleDuplicate,
        }
      : undefined,
    processingError: r.processingError,
    linkedExpenseId: r.expenseId?.toString(),
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

export const receiptService = {
  async uploadReceipt(
    userId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string; size: number },
    language: OcrLanguage = 'eng'
  ): Promise<ReceiptScanDTO> {
    const validated = validateUploadedFile({
      buffer: file.buffer,
      declaredMimeType: file.mimetype,
      originalName: file.originalname,
      sizeBytes: file.size,
    });

    const saved = await storageService.savePrivateFile({
      userId,
      buffer: file.buffer,
      extension: validated.extension,
    });

    const dupExists = await ReceiptScanModel.exists({
      userId,
      'originalFileMetadata.sha256Hash': saved.sha256Hash,
      status: { $in: ['completed', 'confirmed'] },
    });

    const attachment = await AttachmentModel.create({
      userId,
      originalName: validated.sanitizedName,
      storedName: saved.storedName,
      mimeType: validated.verifiedMimeType,
      sizeBytes: file.size,
      sha256Hash: saved.sha256Hash,
      storageProvider: 'local',
      storageKey: saved.storageKey,
      uploadedByUserId: userId,
      status: 'active',
    });

    const scan = await ReceiptScanModel.create({
      userId,
      attachmentId: attachment._id,
      status: 'uploaded',
      ocrLanguage: language,
      storageKey: saved.storageKey,
      originalFileMetadata: {
        originalName: validated.sanitizedName,
        mimeType: validated.verifiedMimeType,
        sizeBytes: file.size,
        sha256Hash: saved.sha256Hash,
      },
      isPossibleDuplicate: Boolean(dupExists),
    });

    return toReceiptDTO(scan);
  },

  async processReceipt(
    userId: string,
    receiptId: string,
    language: OcrLanguage = 'eng'
  ): Promise<ReceiptScanDTO> {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }

    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    if (scan.status === 'confirmed' || scan.status === 'cancelled') {
      throw new BadRequestError(`Cannot process a receipt that is already ${scan.status}`);
    }

    // Avoid redundant re-processing if already completed in the same language
    if (scan.status === 'completed' && scan.ocrLanguage === language) {
      return toReceiptDTO(scan);
    }

    scan.status = 'processing';
    scan.ocrLanguage = language;
    scan.processingError = undefined;
    await scan.save();

    try {
      if (scan.originalFileMetadata.mimeType === 'application/pdf') {
        scan.status = 'completed';
        scan.rawText = '';
        scan.confidence = 0;
        scan.requiresManualVerification = true;
        scan.suggestedCategory = 'Other';
        await scan.save();
        return toReceiptDTO(scan);
      }

      const buffer = await storageService.readPrivateFile(scan.storageKey);
      const ocrOut = await ocrService.extractText(buffer, language);
      const parsed = parseReceiptText(ocrOut.text, ocrOut.confidence);

      scan.status = 'completed';
      scan.rawText = parsed.rawText;
      scan.merchantName = parsed.merchantName;
      scan.totalAmountMinor = parsed.totalAmountMinor;
      scan.subtotalMinor = parsed.subtotalMinor;
      scan.taxAmountMinor = parsed.taxAmountMinor;
      scan.discountMinor = parsed.discountMinor;
      scan.extractedDate = parsed.extractedDate;
      scan.extractedTime = parsed.extractedTime;
      scan.paymentMethod = parsed.paymentMethod;
      scan.invoiceNumber = parsed.invoiceNumber;
      scan.currency = parsed.currency;
      scan.lineItems = parsed.lineItems;
      scan.suggestedCategory = parsed.suggestedCategory;
      scan.confidence = parsed.confidence;
      scan.requiresManualVerification = parsed.requiresManualVerification;
      scan.fieldConfidences = parsed.fieldConfidences;
      await scan.save();

      void notificationService
        .notifyUser({
          userId,
          type: 'receipt_processed',
          title: 'Receipt Ready for Review',
          message: `Receipt "${scan.originalFileMetadata.originalName}" has been processed.`,
          actionUrl: '/receipt-scanner',
          idempotencyKey: `rec_proc_${scan._id.toString()}`,
        })
        .catch(() => undefined);

      return toReceiptDTO(scan);
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'OCR processing failed';
      logger.error(
        {
          receiptId: scan._id.toString(),
          language,
          mimeType: scan.originalFileMetadata.mimeType,
          sizeBytes: scan.originalFileMetadata.sizeBytes,
          errorMessage,
        },
        'Receipt OCR processing failed'
      );
      scan.status = 'failed';
      scan.processingError = errorMessage;
      await scan.save();

      void notificationService
        .notifyUser({
          userId,
          type: 'receipt_failed',
          title: 'Receipt Processing Failed',
          message: `Could not process "${scan.originalFileMetadata.originalName}". Please enter details manually.`,
          actionUrl: '/receipt-scanner',
          idempotencyKey: `rec_fail_${scan._id.toString()}`,
        })
        .catch(() => undefined);

      return toReceiptDTO(scan);
    }
  },

  async listReceipts(userId: string): Promise<ReceiptScanDTO[]> {
    const scans = await ReceiptScanModel.find({ userId }).sort({ createdAt: -1 }).limit(30);
    return scans.map(toReceiptDTO);
  },

  async getReceipt(userId: string, receiptId: string): Promise<ReceiptScanDTO> {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }
    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    return toReceiptDTO(scan);
  },

  async reviewReceipt(
    userId: string,
    receiptId: string,
    input: Partial<{
      merchantName: string;
      totalAmountMinor: number;
      date: string;
      taxAmountMinor: number;
      invoiceNumber: string;
      suggestedCategory: string;
      paymentMethod: PaymentMethod;
    }>
  ): Promise<ReceiptScanDTO> {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }
    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    if (scan.status === 'confirmed' || scan.status === 'cancelled') {
      throw new BadRequestError(`Cannot edit a ${scan.status} receipt`);
    }

    if (input.merchantName !== undefined) scan.merchantName = input.merchantName;
    if (input.totalAmountMinor !== undefined) scan.totalAmountMinor = input.totalAmountMinor;
    if (input.date !== undefined) scan.extractedDate = input.date;
    if (input.taxAmountMinor !== undefined) scan.taxAmountMinor = input.taxAmountMinor;
    if (input.invoiceNumber !== undefined) scan.invoiceNumber = input.invoiceNumber;
    if (input.suggestedCategory !== undefined) scan.suggestedCategory = input.suggestedCategory;
    if (input.paymentMethod !== undefined) scan.paymentMethod = input.paymentMethod;
    scan.requiresManualVerification = false;
    await scan.save();

    return toReceiptDTO(scan);
  },

  async confirmReceipt(
    userId: string,
    receiptId: string,
    input: {
      walletId: string;
      title: string;
      amountMinor: number;
      category: string;
      transactionDate: string;
      paymentMethod: PaymentMethod;
      currency?: CurrencyCode;
      description?: string;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }

    if (input.idempotencyKey) {
      const existingByIdem = await ReceiptScanModel.findOne({
        userId,
        idempotencyKey: input.idempotencyKey,
        status: 'confirmed',
      });
      if (existingByIdem && existingByIdem.expenseId) {
        const exp = await expenseService.getExpense(userId, existingByIdem.expenseId.toString());
        return { receipt: toReceiptDTO(existingByIdem), expense: exp };
      }
    }

    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    if (scan.status === 'confirmed') {
      throw new ConflictError('This receipt has already been confirmed as an expense');
    }
    if (scan.status === 'cancelled') {
      throw new BadRequestError('Cannot confirm a cancelled receipt');
    }

    const created = await expenseService.createExpense(userId, {
      walletId: input.walletId,
      title: input.title,
      amountMinor: input.amountMinor,
      category: input.category,
      transactionDate: input.transactionDate,
      paymentMethod: input.paymentMethod,
      description: input.description,
      notes: input.notes,
      tags: ['receipt-scan'],
      attachmentIds: [scan.attachmentId.toString()],
      receiptId: scan._id.toString(),
      idempotencyKey: input.idempotencyKey,
    });

    await AttachmentModel.updateOne(
      { _id: scan.attachmentId, userId },
      {
        $set: {
          transactionType: 'personal_expense',
          transactionId: created.expense.id,
          expenseId: created.expense.id,
        },
      }
    );

    scan.status = 'confirmed';
    scan.expenseId = new mongoose.Types.ObjectId(created.expense.id);
    if (input.idempotencyKey) scan.idempotencyKey = input.idempotencyKey;
    await scan.save();

    return {
      receipt: toReceiptDTO(scan),
      expense: created.expense,
      wallet: created.wallet,
    };
  },

  async cancelReceipt(userId: string, receiptId: string): Promise<ReceiptScanDTO> {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }
    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    if (scan.status === 'confirmed') {
      throw new BadRequestError('Cannot cancel an already confirmed receipt');
    }
    scan.status = 'cancelled';
    await scan.save();
    return toReceiptDTO(scan);
  },

  async deleteReceipt(userId: string, receiptId: string): Promise<void> {
    if (!mongoose.isValidObjectId(receiptId)) {
      throw new BadRequestError('Invalid receipt ID');
    }
    const scan = await ReceiptScanModel.findOne({ _id: receiptId, userId });
    if (!scan) throw new NotFoundError('Receipt scan not found');
    if (scan.status === 'confirmed') {
      throw new ConflictError('Cannot delete a confirmed receipt linked to an expense');
    }
    await AttachmentModel.updateOne(
      { _id: scan.attachmentId, userId },
      { $set: { status: 'deleted', deletedAt: new Date() } }
    );
    await storageService.deletePrivateFile(scan.storageKey);
    await ReceiptScanModel.deleteOne({ _id: scan._id, userId });
  },
};
