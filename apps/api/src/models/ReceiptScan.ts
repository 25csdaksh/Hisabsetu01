import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IReceiptScan extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  attachmentId: mongoose.Types.ObjectId;
  status: 'uploaded' | 'processed' | 'confirmed' | 'failed';
  rawText?: string;
  merchantName?: string;
  totalAmountMinor?: number;
  extractedDate?: string;
  taxAmountMinor?: number;
  invoiceNumber?: string;
  lineItems: Array<{ description: string; amountMinor?: number }>;
  suggestedCategory: string;
  confidence: number;
  expenseId?: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const receiptScanSchema = new Schema<IReceiptScan>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    attachmentId: { type: Schema.Types.ObjectId, ref: 'Attachment', required: true },
    status: {
      type: String,
      enum: ['uploaded', 'processed', 'confirmed', 'failed'],
      default: 'uploaded',
    },
    rawText: { type: String },
    merchantName: { type: String },
    totalAmountMinor: { type: Number },
    extractedDate: { type: String },
    taxAmountMinor: { type: Number },
    invoiceNumber: { type: String },
    lineItems: [
      {
        description: { type: String, required: true },
        amountMinor: { type: Number },
      },
    ],
    suggestedCategory: { type: String, default: 'Other' },
    confidence: { type: Number, default: 0 },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense' },
  },
  { timestamps: true, collection: 'receipt_scans' }
);

export const ReceiptScanModel: Model<IReceiptScan> =
  mongoose.models.ReceiptScan || mongoose.model<IReceiptScan>('ReceiptScan', receiptScanSchema);
