import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  EXPORT_FORMATS,
  EXPORT_STATUSES,
  EXPORT_TYPES,
  type ExportFormat,
  type ExportStatus,
  type ExportType,
} from '@hisabsetu/constants';

export interface IExportJob extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  exportType: ExportType;
  format: ExportFormat;
  filters?: Record<string, unknown>;
  status: ExportStatus;
  progress: number;
  attempts: number;
  maxAttempts: number;
  nextAttemptAt: Date;
  lockedAt?: Date;
  lockedBy?: string;
  fileKey?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  checksum?: string;
  errorCode?: string;
  errorMessage?: string;
  requestedAt: Date;
  startedAt?: Date;
  completedAt?: Date;
  expiresAt?: Date;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const exportJobSchema = new Schema<IExportJob>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    exportType: { type: String, enum: EXPORT_TYPES, required: true, default: 'all' },
    format: { type: String, enum: EXPORT_FORMATS, required: true },
    filters: { type: Schema.Types.Mixed },
    status: { type: String, enum: EXPORT_STATUSES, required: true, default: 'queued' },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    nextAttemptAt: { type: Date, default: () => new Date() },
    lockedAt: { type: Date },
    lockedBy: { type: String },
    fileKey: { type: String },
    fileName: { type: String },
    mimeType: { type: String },
    fileSize: { type: Number },
    checksum: { type: String },
    errorCode: { type: String },
    errorMessage: { type: String },
    requestedAt: { type: Date, default: () => new Date() },
    startedAt: { type: Date },
    completedAt: { type: Date },
    expiresAt: { type: Date },
    idempotencyKey: { type: String },
  },
  { timestamps: true, collection: 'export_jobs' }
);

exportJobSchema.index({ userId: 1, createdAt: -1 });
exportJobSchema.index({ status: 1, nextAttemptAt: 1 });
exportJobSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
exportJobSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

export const ExportJobModel: Model<IExportJob> =
  mongoose.models.ExportJob || mongoose.model<IExportJob>('ExportJob', exportJobSchema);
