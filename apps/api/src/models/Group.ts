import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@hisabsetu/constants';

export interface IGroup extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  imageUrl?: string;
  currency: CurrencyCode;
  createdByUserId: mongoose.Types.ObjectId;
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const groupSchema = new Schema<IGroup>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300 },
    imageUrl: { type: String },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'groups' }
);

export const GroupModel: Model<IGroup> =
  mongoose.models.Group || mongoose.model<IGroup>('Group', groupSchema);
