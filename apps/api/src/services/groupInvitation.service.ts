import mongoose from 'mongoose';
import type { GroupInvitationDTO } from '@hisabsetu/shared';
import { env } from '../config/env.js';
import { runWithTransaction } from '../config/database.js';
import {
  GroupAuditLogModel,
  GroupInvitationModel,
  GroupMemberModel,
  GroupModel,
  NotificationModel,
  UserModel,
} from '../models/index.js';
import { generateRandomToken, sha256 } from '../utils/crypto.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import { emailService } from './email.service.js';
import { assertGroupAdmin, assertGroupIsActive } from './group.service.js';
import { notificationService } from './notification.service.js';

const INVITE_EXPIRY_HOURS = 72;

export const groupInvitationService = {
  async createInvitation(
    groupId: string,
    adminUserId: string,
    inviteeEmailRaw: string
  ): Promise<{ invitation: GroupInvitationDTO; emailSent: boolean }> {
    const { group } = await assertGroupAdmin(groupId, adminUserId);
    assertGroupIsActive(group);

    const inviteeEmail = inviteeEmailRaw.trim().toLowerCase();
    const [inviter, inviteeUser] = await Promise.all([
      UserModel.findById(adminUserId).select('fullName email').lean(),
      UserModel.findOne({ normalizedEmail: inviteeEmail }).select('_id email').lean(),
    ]);

    if (inviteeUser) {
      const existingMember = await GroupMemberModel.findOne({
        groupId,
        userId: inviteeUser._id,
        status: 'active',
      }).lean();
      if (existingMember) {
        throw new ConflictError('This user is already an active member of the group');
      }
    }

    const existingPending = await GroupInvitationModel.findOne({
      groupId,
      inviteeEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    }).lean();
    if (existingPending) {
      throw new ConflictError('An active invitation for this email already exists');
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + INVITE_EXPIRY_HOURS * 60 * 60 * 1000);

    const invitation = await GroupInvitationModel.create({
      groupId,
      invitedByUserId: adminUserId,
      inviteeEmail,
      inviteeUserId: inviteeUser?._id,
      tokenHash,
      status: 'pending',
      emailStatus: 'pending',
      expiresAt,
    });

    await GroupAuditLogModel.create({
      groupId,
      actorUserId: adminUserId,
      action: 'INVITATION_CREATED',
      entityType: 'GroupInvitation',
      entityId: invitation._id.toString(),
      after: { inviteeEmail, registeredUser: Boolean(inviteeUser) },
    });

    const inviterName = inviter?.fullName ?? 'A HisabSetu user';

    // Always deliver in-app notification FIRST for registered users, independent of Brevo availability
    if (inviteeUser) {
      await notificationService
        .notifyUser({
          userId: inviteeUser._id.toString(),
          type: 'group_invitation',
          title: 'Group Invitation',
          message: `You have been invited to join ${group.name} by ${inviterName}.`,
          actionUrl: '/notifications',
          priority: 'high',
          metadata: {
            invitationId: invitation._id.toString(),
            groupId: group._id.toString(),
            groupName: group.name,
            inviterName,
            invitationDate: invitation.createdAt.toISOString(),
            status: 'pending',
          },
          idempotencyKey: `grp_inv_${invitation._id.toString()}`,
        })
        .catch(() => undefined);
    }

    // Attempt Brevo email delivery as a resilient additional channel; never fail invitation creation
    const inviteUrl = `${env.WEB_URL.replace(/\/$/, '')}/invitations/${rawToken}`;
    let emailSent = false;
    try {
      const emailResult = await emailService.sendGroupInvitationEmail({
        toEmail: inviteeEmail,
        groupName: group.name,
        inviterName,
        inviteUrl,
        expiryHours: INVITE_EXPIRY_HOURS,
      });
      emailSent = emailResult.sent;
      await GroupInvitationModel.updateOne(
        { _id: invitation._id },
        {
          $set: {
            emailStatus: emailSent ? 'sent' : 'not_configured',
            ...(emailResult.error ? { emailError: emailResult.error.slice(0, 300) } : {}),
          },
        }
      );
    } catch (err) {
      emailSent = false;
      await GroupInvitationModel.updateOne(
        { _id: invitation._id },
        {
          $set: {
            emailStatus: 'failed',
            emailError: err instanceof Error ? err.message.slice(0, 300) : 'Email delivery failed',
          },
        }
      );
    }

    return {
      invitation: {
        id: invitation._id.toString(),
        groupId: group._id.toString(),
        groupName: group.name,
        invitedByUserId: adminUserId,
        invitedByName: inviterName,
        inviteeEmail,
        status: invitation.status,
        expiresAt: invitation.expiresAt.toISOString(),
        createdAt: invitation.createdAt.toISOString(),
      },
      emailSent,
    };
  },

  async listGroupInvitations(groupId: string, adminUserId: string): Promise<GroupInvitationDTO[]> {
    await assertGroupAdmin(groupId, adminUserId);
    const invitations = await GroupInvitationModel.find({ groupId })
      .sort({ createdAt: -1 })
      .lean();

    return invitations.map((inv) => ({
      id: inv._id.toString(),
      groupId: inv.groupId.toString(),
      invitedByUserId: inv.invitedByUserId.toString(),
      inviteeEmail: inv.inviteeEmail,
      status:
        inv.status === 'pending' && inv.expiresAt.getTime() <= Date.now()
          ? 'expired'
          : inv.status,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
    }));
  },

  async listMyPendingInvitations(userId: string): Promise<GroupInvitationDTO[]> {
    const user = await UserModel.findById(userId).select('normalizedEmail').lean();
    if (!user) throw new NotFoundError('User not found');

    const invitations = await GroupInvitationModel.find({
      inviteeEmail: user.normalizedEmail,
      status: 'pending',
      expiresAt: { $gt: new Date() },
    })
      .sort({ createdAt: -1 })
      .lean();

    if (invitations.length === 0) return [];

    const groupIds = invitations.map((i) => i.groupId);
    const inviterIds = invitations.map((i) => i.invitedByUserId);
    const [groups, inviters] = await Promise.all([
      GroupModel.find({ _id: { $in: groupIds } }).select('_id name').lean(),
      UserModel.find({ _id: { $in: inviterIds } }).select('_id fullName').lean(),
    ]);
    const groupMap = new Map(groups.map((g) => [g._id.toString(), g.name]));
    const inviterMap = new Map(inviters.map((u) => [u._id.toString(), u.fullName]));

    return invitations.map((inv) => ({
      id: inv._id.toString(),
      groupId: inv.groupId.toString(),
      groupName: groupMap.get(inv.groupId.toString()),
      invitedByUserId: inv.invitedByUserId.toString(),
      invitedByName: inviterMap.get(inv.invitedByUserId.toString()),
      inviteeEmail: inv.inviteeEmail,
      status: inv.status,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
    }));
  },

  async acceptInvitationById(invitationId: string, userId: string): Promise<{ groupId: string }> {
    if (!mongoose.isValidObjectId(invitationId)) {
      throw new BadRequestError('Invalid invitation ID');
    }
    const user = await UserModel.findById(userId).select('normalizedEmail').lean();
    if (!user) throw new NotFoundError('User not found');

    const invitation = await GroupInvitationModel.findById(invitationId);
    if (!invitation) {
      throw new NotFoundError('Invitation not found');
    }

    const isOwner =
      invitation.inviteeUserId?.toString() === userId ||
      invitation.inviteeEmail === user.normalizedEmail;
    if (!isOwner) {
      throw new ForbiddenError('This invitation was issued for a different account');
    }

    if (invitation.status !== 'pending') {
      throw new BadRequestError(`Invitation has already been ${invitation.status}`);
    }

    if (invitation.expiresAt.getTime() <= Date.now()) {
      invitation.status = 'expired';
      await invitation.save();
      await NotificationModel.updateMany(
        { userId, 'metadata.invitationId': invitation._id.toString() },
        { $set: { isRead: true, readAt: new Date(), 'metadata.status': 'expired' } }
      );
      throw new BadRequestError('Invitation has expired');
    }

    const group = await GroupModel.findById(invitation.groupId);
    if (!group || group.status === 'archived') {
      throw new BadRequestError('Group is unavailable or archived');
    }

    await runWithTransaction(async (session) => {
      const updated = await GroupInvitationModel.findOneAndUpdate(
        { _id: invitation._id, status: 'pending' },
        { $set: { status: 'accepted', acceptedAt: new Date(), inviteeUserId: userId } },
        { new: true, session: session ?? undefined }
      );
      if (!updated) {
        throw new ConflictError('Invitation was already processed');
      }

      await GroupMemberModel.findOneAndUpdate(
        { groupId: invitation.groupId, userId },
        {
          $set: {
            status: 'active',
            role: 'member',
            invitedByUserId: invitation.invitedByUserId,
            joinedAt: new Date(),
          },
        },
        { upsert: true, new: true, session: session ?? undefined }
      );

      await GroupAuditLogModel.create(
        [
          {
            groupId: invitation.groupId,
            actorUserId: userId,
            action: 'INVITATION_ACCEPTED',
            entityType: 'GroupInvitation',
            entityId: invitation._id.toString(),
          },
        ],
        { session: session ?? undefined }
      );
    });

    await NotificationModel.updateMany(
      { userId, 'metadata.invitationId': invitation._id.toString() },
      { $set: { isRead: true, readAt: new Date(), 'metadata.status': 'accepted' } }
    );

    return { groupId: invitation.groupId.toString() };
  },

  async rejectInvitationById(invitationId: string, userId: string): Promise<void> {
    if (!mongoose.isValidObjectId(invitationId)) {
      throw new BadRequestError('Invalid invitation ID');
    }
    const user = await UserModel.findById(userId).select('normalizedEmail').lean();
    if (!user) throw new NotFoundError('User not found');

    const invitation = await GroupInvitationModel.findById(invitationId);
    if (!invitation) {
      throw new NotFoundError('Invitation not found');
    }

    const isOwner =
      invitation.inviteeUserId?.toString() === userId ||
      invitation.inviteeEmail === user.normalizedEmail;
    if (!isOwner) {
      throw new ForbiddenError('This invitation was issued for a different account');
    }

    if (invitation.status !== 'pending') {
      throw new BadRequestError(`Invitation has already been ${invitation.status}`);
    }

    invitation.status = 'rejected';
    await invitation.save();

    await NotificationModel.updateMany(
      { userId, 'metadata.invitationId': invitation._id.toString() },
      { $set: { isRead: true, readAt: new Date(), 'metadata.status': 'rejected' } }
    );
  },

  async acceptInvitation(token: string, userId: string): Promise<{ groupId: string }> {
    const tokenHash = sha256(token);
    const user = await UserModel.findById(userId).select('normalizedEmail').lean();
    if (!user) throw new NotFoundError('User not found');

    const invitation = await GroupInvitationModel.findOne({ tokenHash });
    if (!invitation) {
      throw new NotFoundError('Invitation not found');
    }

    if (invitation.inviteeEmail !== user.normalizedEmail) {
      throw new ForbiddenError('This invitation was issued for a different email address');
    }

    if (invitation.status !== 'pending') {
      throw new BadRequestError(`Invitation has already been ${invitation.status}`);
    }

    if (invitation.expiresAt.getTime() <= Date.now()) {
      invitation.status = 'expired';
      await invitation.save();
      throw new BadRequestError('Invitation has expired');
    }

    const group = await GroupModel.findById(invitation.groupId);
    if (!group || group.status === 'archived') {
      throw new BadRequestError('Group is unavailable or archived');
    }

    await runWithTransaction(async (session) => {
      const updated = await GroupInvitationModel.findOneAndUpdate(
        { _id: invitation._id, status: 'pending' },
        { $set: { status: 'accepted', acceptedAt: new Date(), inviteeUserId: userId } },
        { new: true, session: session ?? undefined }
      );
      if (!updated) {
        throw new ConflictError('Invitation was already processed');
      }

      await GroupMemberModel.findOneAndUpdate(
        { groupId: invitation.groupId, userId },
        {
          $set: {
            status: 'active',
            role: 'member',
            invitedByUserId: invitation.invitedByUserId,
            joinedAt: new Date(),
          },
        },
        { upsert: true, new: true, session: session ?? undefined }
      );

      await GroupAuditLogModel.create(
        [
          {
            groupId: invitation.groupId,
            actorUserId: userId,
            action: 'INVITATION_ACCEPTED',
            entityType: 'GroupInvitation',
            entityId: invitation._id.toString(),
          },
        ],
        { session: session ?? undefined }
      );
    });

    await NotificationModel.updateMany(
      { userId, 'metadata.invitationId': invitation._id.toString() },
      { $set: { isRead: true, readAt: new Date(), 'metadata.status': 'accepted' } }
    );

    return { groupId: invitation.groupId.toString() };
  },

  async rejectInvitation(token: string, userId: string): Promise<void> {
    const tokenHash = sha256(token);
    const user = await UserModel.findById(userId).select('normalizedEmail').lean();
    if (!user) throw new NotFoundError('User not found');

    const invitation = await GroupInvitationModel.findOne({ tokenHash });
    if (!invitation) {
      throw new NotFoundError('Invitation not found');
    }

    if (invitation.inviteeEmail !== user.normalizedEmail) {
      throw new ForbiddenError('This invitation was issued for a different email address');
    }

    if (invitation.status !== 'pending') {
      throw new BadRequestError(`Invitation has already been ${invitation.status}`);
    }

    invitation.status = 'rejected';
    await invitation.save();
  },

  async revokeInvitation(
    groupId: string,
    adminUserId: string,
    invitationId: string
  ): Promise<void> {
    await assertGroupAdmin(groupId, adminUserId);
    if (!mongoose.isValidObjectId(invitationId)) {
      throw new BadRequestError('Invalid invitation ID');
    }

    const invitation = await GroupInvitationModel.findOne({
      _id: invitationId,
      groupId,
      status: 'pending',
    });
    if (!invitation) {
      throw new NotFoundError('Pending invitation not found');
    }

    invitation.status = 'revoked';
    invitation.revokedAt = new Date();
    await invitation.save();
  },
};
