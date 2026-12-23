import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  NOTIFICATION_CHANNELS,
  REMINDER_TYPES,
  type NotificationChannel,
  type ReminderType,
} from '@hisabsetu/constants';

export interface IReminder extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  title: string;
  description?: string;
  reminderType: ReminderType;
  scheduledAt: Date;
  timezone: string;
  channels: NotificationChannel[];
  status: 'scheduled' | 'processing' | 'completed' | 'cancelled' | 'failed';
  lastTriggeredAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const reminderSchema = new Schema<IReminder>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, trim: true, maxlength: 500 },
    reminderType: { type: String, enum: REMINDER_TYPES, default: 'personal' },
    scheduledAt: { type: Date, required: true, index: true },
    timezone: { type: String, default: 'Asia/Kolkata' },
    channels: {
      type: [{ type: String, enum: NOTIFICATION_CHANNELS }],
      default: ['in_app'],
    },
    status: {
      type: String,
      enum: ['scheduled', 'processing', 'completed', 'cancelled', 'failed'],
      default: 'scheduled',
      index: true,
    },
    lastTriggeredAt: { type: Date },
  },
  { timestamps: true, collection: 'reminders' }
);

reminderSchema.index({ userId: 1, status: 1, scheduledAt: 1 });
reminderSchema.index({ status: 1, scheduledAt: 1 });

export const ReminderModel: Model<IReminder> =
  mongoose.models.Reminder || mongoose.model<IReminder>('Reminder', reminderSchema);
