import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@hisabsetu/constants';

export interface IGroupSettlement extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  fromUserId: mongoose.Types.ObjectId;
  toUserId: mongoose.Types.ObjectId;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  paymentMethod?: 'manual' | 'upi';
  walletId?: mongoose.Types.ObjectId;
  upiId?: string;
  upiRef?: string;
  paymentStatus?: 'pending' | 'initiated' | 'paid' | 'failed' | 'cancelled';
  isUserConfirmed?: boolean;
  notes?: string;
  settledAt: Date;
  recordedByUserId: mongoose.Types.ObjectId;
  reversedAt?: Date;
  reversedByUserId?: mongoose.Types.ObjectId;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const groupSettlementSchema = new Schema<IGroupSettlement>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    fromUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    toUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    status: {
      type: String,
      enum: ['pending', 'completed', 'cancelled', 'reversed'],
      default: 'completed',
    },
    paymentMethod: { type: String, enum: ['manual', 'upi'], default: 'manual' },
    walletId: { type: Schema.Types.ObjectId, ref: 'Wallet' },
    upiId: { type: String, trim: true, maxlength: 320 },
    upiRef: { type: String, trim: true, maxlength: 100 },
    paymentStatus: {
      type: String,
      enum: ['pending', 'initiated', 'paid', 'failed', 'cancelled'],
    },
    isUserConfirmed: { type: Boolean, default: false },
    notes: { type: String, trim: true, maxlength: 300 },
    settledAt: { type: Date, default: Date.now },
    recordedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reversedAt: { type: Date },
    reversedByUserId: { type: Schema.Types.ObjectId, ref: 'User' },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true, collection: 'group_settlements' }
);

groupSettlementSchema.index({ groupId: 1, status: 1, settledAt: -1 });
groupSettlementSchema.index(
  { groupId: 1, recordedByUserId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const GroupSettlementModel: Model<IGroupSettlement> =
  mongoose.models.GroupSettlement ||
  mongoose.model<IGroupSettlement>('GroupSettlement', groupSettlementSchema);
