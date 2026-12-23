import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface ISession extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  refreshTokenHash: string;
  tokenFamilyId: string;
  deviceInfo?: string;
  userAgent?: string;
  ipAddress?: string;
  rememberDevice: boolean;
  expiresAt: Date;
  lastUsedAt: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<ISession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    refreshTokenHash: { type: String, required: true, unique: true },
    tokenFamilyId: { type: String, required: true, index: true },
    deviceInfo: { type: String, trim: true, maxlength: 150 },
    userAgent: { type: String, trim: true, maxlength: 300 },
    ipAddress: { type: String, trim: true, maxlength: 64 },
    rememberDevice: { type: Boolean, default: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    lastUsedAt: { type: Date, default: Date.now },
    revokedAt: { type: Date },
  },
  { timestamps: true, collection: 'sessions' }
);

sessionSchema.index({ userId: 1, revokedAt: 1 });

export const SessionModel: Model<ISession> =
  mongoose.models.Session || mongoose.model<ISession>('Session', sessionSchema);
