import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type SecurityEventType =
  | 'login_success'
  | 'login_failed'
  | 'otp_verified'
  | 'otp_failed'
  | 'password_reset_requested'
  | 'password_reset_completed'
  | 'session_created'
  | 'session_revoked'
  | 'refresh_reuse_detected'
  | 'suspicious_attempt';

export interface ISecurityEvent extends Document {
  _id: mongoose.Types.ObjectId;
  userId?: mongoose.Types.ObjectId;
  email?: string;
  eventType: SecurityEventType;
  ipAddress?: string;
  userAgent?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const securityEventSchema = new Schema<ISecurityEvent>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    email: { type: String, lowercase: true, trim: true },
    eventType: {
      type: String,
      enum: [
        'login_success',
        'login_failed',
        'otp_verified',
        'otp_failed',
        'password_reset_requested',
        'password_reset_completed',
        'session_created',
        'session_revoked',
        'refresh_reuse_detected',
        'suspicious_attempt',
      ],
      required: true,
      index: true,
    },
    ipAddress: { type: String },
    userAgent: { type: String },
    metadata: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'security_events' }
);

securityEventSchema.index({ userId: 1, createdAt: -1 });

export const SecurityEventModel: Model<ISecurityEvent> =
  mongoose.models.SecurityEvent ||
  mongoose.model<ISecurityEvent>('SecurityEvent', securityEventSchema);
