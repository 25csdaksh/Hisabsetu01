import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IDeviceToken extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceId?: string;
  status: 'active' | 'invalid' | 'revoked';
  lastUsedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const deviceTokenSchema = new Schema<IDeviceToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    token: { type: String, required: true, unique: true },
    platform: { type: String, enum: ['ios', 'android', 'web'], required: true },
    deviceId: { type: String, trim: true },
    status: { type: String, enum: ['active', 'invalid', 'revoked'], default: 'active', index: true },
    lastUsedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, collection: 'device_tokens' }
);

deviceTokenSchema.index({ userId: 1, status: 1 });

export const DeviceTokenModel: Model<IDeviceToken> =
  mongoose.models.DeviceToken || mongoose.model<IDeviceToken>('DeviceToken', deviceTokenSchema);
