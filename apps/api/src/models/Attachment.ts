import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IAttachment extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  transactionType?: 'personal_expense' | 'group_expense';
  transactionId?: mongoose.Types.ObjectId;
  groupId?: mongoose.Types.ObjectId;
  expenseId?: mongoose.Types.ObjectId;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  storageProvider: 'local' | 's3';
  storageKey: string;
  uploadedByUserId: mongoose.Types.ObjectId;
  status: 'active' | 'deleted';
  deletedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IAttachment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    transactionType: { type: String, enum: ['personal_expense', 'group_expense'] },
    transactionId: { type: Schema.Types.ObjectId, index: true },
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', index: true },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', index: true },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256Hash: { type: String, required: true, index: true },
    storageProvider: { type: String, enum: ['local', 's3'], default: 'local' },
    storageKey: { type: String, required: true, unique: true },
    uploadedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['active', 'deleted'], default: 'active', index: true },
    deletedAt: { type: Date },
  },
  { timestamps: true, collection: 'attachments' }
);

attachmentSchema.index({ transactionType: 1, transactionId: 1, status: 1 });

export const AttachmentModel: Model<IAttachment> =
  mongoose.models.Attachment || mongoose.model<IAttachment>('Attachment', attachmentSchema);
