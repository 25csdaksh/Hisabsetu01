import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IEmailOtp extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  email: string;
  otpHash: string;
  purpose: 'verify_email' | 'change_email';
  expiresAt: Date;
  lastSentAt: Date;
  resendCount: number;
  attempts: number;
  consumedAt?: Date;
  createdAt: Date;
}

const emailOtpSchema = new Schema<IEmailOtp>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    email: { type: String, required: true, lowercase: true, trim: true, index: true },
    otpHash: { type: String, required: true },
    purpose: { type: String, enum: ['verify_email', 'change_email'], default: 'verify_email' },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    lastSentAt: { type: Date, required: true, default: Date.now },
    resendCount: { type: Number, default: 0 },
    attempts: { type: Number, default: 0 },
    consumedAt: { type: Date },
  },
  { timestamps: true, collection: 'email_otps' }
);

emailOtpSchema.index({ email: 1, purpose: 1, createdAt: -1 });

export const EmailOtpModel: Model<IEmailOtp> =
  mongoose.models.EmailOtp || mongoose.model<IEmailOtp>('EmailOtp', emailOtpSchema);
