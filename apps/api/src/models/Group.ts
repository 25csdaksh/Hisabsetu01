import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  GROUP_CATEGORIES,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type GroupCategory,
} from '@hisabsetu/constants';

export interface IGroup extends Document {
  _id: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  imageUrl?: string;
  category: GroupCategory;
  currency: CurrencyCode;
  createdByUserId: mongoose.Types.ObjectId;
  status: 'active' | 'archived';
  isArchived: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const groupSchema = new Schema<IGroup>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300 },
    imageUrl: { type: String },
    category: { type: String, enum: GROUP_CATEGORIES, default: 'friends' },
    currency: { type: String, enum: Object.keys(SUPPORTED_CURRENCIES), default: 'INR' },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: ['active', 'archived'], default: 'active', index: true },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'groups' }
);

export const GroupModel: Model<IGroup> =
  mongoose.models.Group || mongoose.model<IGroup>('Group', groupSchema);
