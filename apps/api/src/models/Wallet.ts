import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  SUPPORTED_CURRENCIES,
  WALLET_TYPES,
  type CurrencyCode,
  type WalletType,
} from '@hisabsetu/constants';

export interface IWallet extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  name: string;
  type: WalletType;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  currency: CurrencyCode;
  description?: string;
  icon: string;
  color: string;
  isDefault: boolean;
  isActive: boolean;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const walletSchema = new Schema<IWallet>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 60 },
    type: { type: String, enum: WALLET_TYPES, required: true },
    openingBalanceMinor: { type: Number, required: true, min: 0 },
    currentBalanceMinor: { type: Number, required: true },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    description: { type: String, trim: true, maxlength: 250 },
    icon: { type: String, default: 'wallet' },
    color: { type: String, default: '#065F46' },
    isDefault: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'wallets' }
);

walletSchema.index({ userId: 1, isArchived: 1, isActive: 1 });
walletSchema.index({ userId: 1, name: 1 }, { unique: true });

export const WalletModel: Model<IWallet> =
  mongoose.models.Wallet || mongoose.model<IWallet>('Wallet', walletSchema);
