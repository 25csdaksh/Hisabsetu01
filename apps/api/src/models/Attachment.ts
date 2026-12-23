import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IAttachment extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  expenseId?: mongoose.Types.ObjectId;
  originalName: string;
  storedName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
  storageProvider: 'local' | 's3';
  storageKey: string;
  createdAt: Date;
  updatedAt: Date;
}

const attachmentSchema = new Schema<IAttachment>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    expenseId: { type: Schema.Types.ObjectId, ref: 'Expense', index: true },
    originalName: { type: String, required: true },
    storedName: { type: String, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    sha256Hash: { type: String, required: true, index: true },
    storageProvider: { type: String, enum: ['local', 's3'], default: 'local' },
    storageKey: { type: String, required: true, unique: true },
  },
  { timestamps: true, collection: 'attachments' }
);

export const AttachmentModel: Model<IAttachment> =
  mongoose.models.Attachment || mongoose.model<IAttachment>('Attachment', attachmentSchema);
