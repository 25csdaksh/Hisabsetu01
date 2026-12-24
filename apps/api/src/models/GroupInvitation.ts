import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IGroupInvitation extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  invitedByUserId: mongoose.Types.ObjectId;
  inviteeEmail: string;
  inviteeUserId?: mongoose.Types.ObjectId;
  tokenHash: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'revoked';
  emailStatus?: 'pending' | 'sent' | 'failed' | 'not_configured';
  emailError?: string;
  expiresAt: Date;
  acceptedAt?: Date;
  revokedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const groupInvitationSchema = new Schema<IGroupInvitation>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    invitedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    inviteeEmail: { type: String, required: true, lowercase: true, trim: true, index: true },
    inviteeUserId: { type: Schema.Types.ObjectId, ref: 'User', index: true },
    tokenHash: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: ['pending', 'accepted', 'rejected', 'expired', 'revoked'],
      default: 'pending',
    },
    emailStatus: {
      type: String,
      enum: ['pending', 'sent', 'failed', 'not_configured'],
      default: 'pending',
    },
    emailError: { type: String, maxlength: 300 },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date },
    revokedAt: { type: Date },
  },
  { timestamps: true, collection: 'group_invitations' }
);

groupInvitationSchema.index({ groupId: 1, inviteeEmail: 1, status: 1 });
groupInvitationSchema.index({ inviteeEmail: 1, status: 1 });

export const GroupInvitationModel: Model<IGroupInvitation> =
  mongoose.models.GroupInvitation ||
  mongoose.model<IGroupInvitation>('GroupInvitation', groupInvitationSchema);
