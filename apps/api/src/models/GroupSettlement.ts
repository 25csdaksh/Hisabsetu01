import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@hisabsetu/constants';

export interface IGroupSettlement extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  fromUserId: mongoose.Types.ObjectId;
  toUserId: mongoose.Types.ObjectId;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'completed' | 'cancelled' | 'reversed';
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
    status: { type: String, enum: ['completed', 'cancelled', 'reversed'], default: 'completed' },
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
