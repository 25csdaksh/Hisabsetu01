import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  SPLIT_METHODS,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type SplitMethod,
} from '@hisabsetu/constants';

export interface IGroupExpense extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  paidByUserId: mongoose.Types.ObjectId;
  payers?: Array<{
    userId: mongoose.Types.ObjectId;
    amountMinor: number;
  }>;
  category: string;
  description?: string;
  notes?: string;
  expenseDate: Date;
  splitMethod: SplitMethod;
  splits: Array<{
    userId: mongoose.Types.ObjectId;
    shareMinor: number;
    percentage?: number;
    shares?: number;
  }>;
  status: 'active' | 'deleted';
  attachmentIds: mongoose.Types.ObjectId[];
  createdByUserId: mongoose.Types.ObjectId;
  updatedByUserId?: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const groupExpenseSchema = new Schema<IGroupExpense>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    totalAmountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    paidByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    payers: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        amountMinor: { type: Number, required: true, min: 1 },
      },
    ],
    category: { type: String, default: 'Other' },
    description: { type: String, trim: true, maxlength: 400 },
    notes: { type: String, trim: true, maxlength: 400 },
    expenseDate: { type: Date, required: true, index: true },
    splitMethod: { type: String, enum: SPLIT_METHODS, required: true },
    splits: [
      {
        userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        shareMinor: { type: Number, required: true, min: 0 },
        percentage: { type: Number },
        shares: { type: Number },
      },
    ],
    status: { type: String, enum: ['active', 'deleted'], default: 'active' },
    attachmentIds: [{ type: Schema.Types.ObjectId, ref: 'Attachment' }],
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    updatedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    idempotencyKey: { type: String, trim: true },
    isDeleted: { type: Boolean, default: false, index: true },
  },
  { timestamps: true, collection: 'group_expenses' }
);

groupExpenseSchema.index({ groupId: 1, isDeleted: 1, expenseDate: -1 });
groupExpenseSchema.index(
  { groupId: 1, createdByUserId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const GroupExpenseModel: Model<IGroupExpense> =
  mongoose.models.GroupExpense || mongoose.model<IGroupExpense>('GroupExpense', groupExpenseSchema);
