import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { EXPORT_FORMATS, type ExportFormat } from '@hisabsetu/constants';

export interface IExportJob extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  format: ExportFormat;
  type: string;
  status: 'pending' | 'completed' | 'failed';
  fileName?: string;
  mimeType?: string;
  storageKey?: string;
  filters?: Record<string, unknown>;
  errorMessage?: string;
  createdAt: Date;
  updatedAt: Date;
}

const exportJobSchema = new Schema<IExportJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    format: { type: String, enum: EXPORT_FORMATS, required: true },
    type: { type: String, required: true },
    status: { type: String, enum: ['pending', 'completed', 'failed'], default: 'pending' },
    fileName: { type: String },
    mimeType: { type: String },
    storageKey: { type: String },
    filters: { type: Schema.Types.Mixed },
    errorMessage: { type: String },
  },
  { timestamps: true, collection: 'export_jobs' }
);

exportJobSchema.index({ userId: 1, createdAt: -1 });

export const ExportJobModel: Model<IExportJob> =
  mongoose.models.ExportJob || mongoose.model<IExportJob>('ExportJob', exportJobSchema);
