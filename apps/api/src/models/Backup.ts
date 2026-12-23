import mongoose, { Schema, type Document, type Model } from 'mongoose';
import { BACKUP_STATUSES, type BackupStatus } from '@hisabsetu/constants';

export interface IBackup extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  backupType: 'manual' | 'full_user_data';
  status: BackupStatus;
  fileKey?: string;
  fileName?: string;
  fileSize?: number;
  checksum?: string;
  encryptionVersion: 'none' | 'aes-256-gcm-v1';
  schemaVersion: string;
  counts?: {
    wallets: number;
    expenses: number;
    transfers: number;
    categories: number;
    groups: number;
    groupExpenses: number;
    settlements: number;
    receipts: number;
    notifications: number;
    reminders: number;
  };
  errorCode?: string;
  completedAt?: Date;
  expiresAt?: Date;
  deletedAt?: Date;
  idempotencyKey?: string;
  createdAt: Date;
  updatedAt: Date;
}

const backupSchema = new Schema<IBackup>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    backupType: {
      type: String,
      enum: ['manual', 'full_user_data'],
      required: true,
      default: 'full_user_data',
    },
    status: { type: String, enum: BACKUP_STATUSES, required: true, default: 'queued' },
    fileKey: { type: String },
    fileName: { type: String },
    fileSize: { type: Number },
    checksum: { type: String },
    encryptionVersion: {
      type: String,
      enum: ['none', 'aes-256-gcm-v1'],
      required: true,
      default: 'none',
    },
    schemaVersion: { type: String, required: true, default: '1.0.0' },
    counts: { type: Schema.Types.Mixed },
    errorCode: { type: String },
    completedAt: { type: Date },
    expiresAt: { type: Date },
    deletedAt: { type: Date },
    idempotencyKey: { type: String },
  },
  { timestamps: true, collection: 'backups' }
);

backupSchema.index({ userId: 1, createdAt: -1 });
backupSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
backupSchema.index(
  { userId: 1, idempotencyKey: 1 },
  {
    unique: true,
    partialFilterExpression: { idempotencyKey: { $type: 'string' } },
  }
);

export const BackupModel: Model<IBackup> =
  mongoose.models.Backup || mongoose.model<IBackup>('Backup', backupSchema);
