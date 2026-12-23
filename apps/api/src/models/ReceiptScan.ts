import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  OCR_LANGUAGES,
  PAYMENT_METHODS,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type OcrLanguage,
  type PaymentMethod,
} from '@hisabsetu/constants';

export interface IReceiptScan extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  attachmentId: mongoose.Types.ObjectId;
  status: 'uploaded' | 'processing' | 'completed' | 'failed' | 'confirmed' | 'cancelled';
  ocrLanguage: OcrLanguage;
  storageKey: string;
  originalFileMetadata: {
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    sha256Hash: string;
  };
  rawText?: string;
  merchantName?: string;
  totalAmountMinor?: number;
  subtotalMinor?: number;
  taxAmountMinor?: number;
  discountMinor?: number;
  extractedDate?: string;
  extractedTime?: string;
  paymentMethod?: PaymentMethod;
  invoiceNumber?: string;
  currency: CurrencyCode;
  lineItems: Array<{
    description: string;
    quantity?: number;
    unitPriceMinor?: number;
    amountMinor?: number;
  }>;
  suggestedCategory: string;
  confidence: number;
  requiresManualVerification: boolean;
  fieldConfidences: Record<string, number>;
  isPossibleDuplicate: boolean;
  processingError?: string;
  expenseId?: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const receiptScanSchema = new Schema<IReceiptScan>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    attachmentId: { type: Schema.Types.ObjectId, ref: 'Attachment', required: true },
    status: {
      type: String,
      enum: ['uploaded', 'processing', 'completed', 'failed', 'confirmed', 'cancelled'],
      default: 'uploaded',
      index: true,
    },
    ocrLanguage: { type: String, enum: OCR_LANGUAGES, default: 'eng' },
    storageKey: { type: String, required: true },
    originalFileMetadata: {
      originalName: { type: String, required: true },
      mimeType: { type: String, required: true },
      sizeBytes: { type: Number, required: true },
      sha256Hash: { type: String, required: true },
    },
    rawText: { type: String },
    merchantName: { type: String },
    totalAmountMinor: { type: Number },
    subtotalMinor: { type: Number },
    taxAmountMinor: { type: Number },
    discountMinor: { type: Number },
    extractedDate: { type: String },
    extractedTime: { type: String },
    paymentMethod: { type: String, enum: PAYMENT_METHODS },
    invoiceNumber: { type: String },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    lineItems: [
      {
        description: { type: String, required: true },
        quantity: { type: Number },
        unitPriceMinor: { type: Number },
        amountMinor: { type: Number },
      },
    ],
    suggestedCategory: { type: String, default: 'Other' },
    confidence: { type: Number, default: 0 },
    requiresManualVerification: { type: Boolean, default: true },
    fieldConfidences: { type: Schema.Types.Mixed, default: {} },
    isPossibleDuplicate: { type: Boolean, default: false },
    processingError: { type: String },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense' },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true, collection: 'receipt_scans' }
);

receiptScanSchema.index({ userId: 1, createdAt: -1 });
receiptScanSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const ReceiptScanModel: Model<IReceiptScan> =
  mongoose.models.ReceiptScan || mongoose.model<IReceiptScan>('ReceiptScan', receiptScanSchema);
