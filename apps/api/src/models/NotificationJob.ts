import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface INotificationJob extends Document {
  _id: mongoose.Types.ObjectId;
  jobType: 'reminder_trigger' | 'email_delivery' | 'push_delivery';
  userId: mongoose.Types.ObjectId;
  referenceId?: string;
  payload: Record<string, unknown>;
  scheduledAt: Date;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  attempts: number;
  maxAttempts: number;
  lockedAt?: Date;
  lockedBy?: string;
  lastError?: string;
  idempotencyKey?: string;
  completedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationJobSchema = new Schema<INotificationJob>(
  {
    jobType: {
      type: String,
      enum: ['reminder_trigger', 'email_delivery', 'push_delivery'],
      required: true,
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    referenceId: { type: String },
    payload: { type: Schema.Types.Mixed, default: {} },
    scheduledAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'processing', 'completed', 'failed'],
      default: 'pending',
      index: true,
    },
    attempts: { type: Number, default: 0 },
    maxAttempts: { type: Number, default: 3 },
    lockedAt: { type: Date },
    lockedBy: { type: String },
    lastError: { type: String },
    idempotencyKey: { type: String, trim: true },
    completedAt: { type: Date },
  },
  { timestamps: true, collection: 'notification_jobs' }
);

notificationJobSchema.index({ status: 1, scheduledAt: 1 });
notificationJobSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }
);

export const NotificationJobModel: Model<INotificationJob> =
  mongoose.models.NotificationJob ||
  mongoose.model<INotificationJob>('NotificationJob', notificationJobSchema);
