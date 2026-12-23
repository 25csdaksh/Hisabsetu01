import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  PAYMENT_METHODS,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type PaymentMethod,
} from '@hisabsetu/constants';

export interface IExpense extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  walletId: mongoose.Types.ObjectId;
  title: string;
  amountMinor: number;
  currency: CurrencyCode;
  category: string;
  subcategory?: string;
  transactionDate: Date;
  transactionTime?: string;
  paymentMethod: PaymentMethod;
  description?: string;
  notes?: string;
  tags: string[];
  location?: string;
  attachmentIds: mongoose.Types.ObjectId[];
  receiptId?: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  isDeleted: boolean;
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const expenseSchema = new Schema<IExpense>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    walletId: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    category: { type: String, required: true, trim: true, index: true },
    subcategory: { type: String, trim: true, maxlength: 60 },
    transactionDate: { type: Date, required: true, index: true },
    transactionTime: { type: String, trim: true },
    paymentMethod: { type: String, enum: PAYMENT_METHODS, default: 'cash' },
    description: { type: String, trim: true, maxlength: 500 },
    notes: { type: String, trim: true, maxlength: 500 },
    tags: { type: [String], default: [] },
    location: { type: String, trim: true, maxlength: 150 },
    attachmentIds: [{ type: Schema.Types.ObjectId, ref: 'Attachment' }],
    receiptId: { type: Schema.Types.ObjectId, ref: 'ReceiptScan' },
    idempotencyKey: { type: String, trim: true },
    isDeleted: { type: Boolean, default: false, index: true },
    deletedAt: { type: Date },
  },
  { timestamps: true, collection: 'expenses' }
);

expenseSchema.index({ userId: 1, isDeleted: 1, transactionDate: -1 });
expenseSchema.index({ userId: 1, isDeleted: 1, category: 1, transactionDate: -1 });
expenseSchema.index({ userId: 1, isDeleted: 1, walletId: 1, transactionDate: -1 });
expenseSchema.index({ userId: 1, isDeleted: 1, paymentMethod: 1, transactionDate: -1 });
expenseSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const ExpenseModel: Model<IExpense> =
  mongoose.models.Expense || mongoose.model<IExpense>('Expense', expenseSchema);
