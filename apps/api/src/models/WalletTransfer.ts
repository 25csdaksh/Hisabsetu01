import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@hisabsetu/constants';

export interface IWalletTransfer extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  fromWalletId: mongoose.Types.ObjectId;
  toWalletId: mongoose.Types.ObjectId;
  amountMinor: number;
  currency: CurrencyCode;
  notes?: string;
  transferDate: Date;
  status: 'completed' | 'reversed';
  linkedDebitTransactionId: string;
  linkedCreditTransactionId: string;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const walletTransferSchema = new Schema<IWalletTransfer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    fromWalletId: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true, index: true },
    toWalletId: { type: Schema.Types.ObjectId, ref: 'Wallet', required: true, index: true },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    notes: { type: String, trim: true, maxlength: 300 },
    transferDate: { type: Date, required: true, default: Date.now, index: true },
    status: { type: String, enum: ['completed', 'reversed'], default: 'completed' },
    linkedDebitTransactionId: { type: String, required: true },
    linkedCreditTransactionId: { type: String, required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true, collection: 'wallet_transfers' }
);

walletTransferSchema.index({ userId: 1, transferDate: -1 });
walletTransferSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const WalletTransferModel: Model<IWalletTransfer> =
  mongoose.models.WalletTransfer ||
  mongoose.model<IWalletTransfer>('WalletTransfer', walletTransferSchema);
