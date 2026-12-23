import mongoose, { Schema, type Document, type Model } from 'mongoose';

export interface IGroupAuditLog extends Document {
  _id: mongoose.Types.ObjectId;
  groupId: mongoose.Types.ObjectId;
  actorUserId: mongoose.Types.ObjectId;
  action: string;
  entityType: string;
  entityId?: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  createdAt: Date;
}

const groupAuditLogSchema = new Schema<IGroupAuditLog>(
  {
    groupId: { type: Schema.Types.ObjectId, ref: 'Group', required: true, index: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String },
    before: { type: Schema.Types.Mixed },
    after: { type: Schema.Types.Mixed },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'group_audit_logs' }
);

groupAuditLogSchema.index({ groupId: 1, createdAt: -1 });

export const GroupAuditLogModel: Model<IGroupAuditLog> =
  mongoose.models.GroupAuditLog ||
  mongoose.model<IGroupAuditLog>('GroupAuditLog', groupAuditLogSchema);
