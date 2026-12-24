import mongoose from 'mongoose';
import { calculateGroupMemberBalances } from '@hisabsetu/calculations';
import type { CurrencyCode, GroupCategory } from '@hisabsetu/constants';
import type { GroupAuditLogDTO, GroupDTO, GroupMemberDTO } from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import {
  GroupAuditLogModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  GroupSettlementModel,
  UserModel,
  type IGroup,
} from '../models/index.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';

export async function assertGroupAccess(groupId: string, userId: string) {
  if (!mongoose.isValidObjectId(groupId)) {
    throw new BadRequestError('Invalid group ID');
  }
  const [group, membership] = await Promise.all([
    GroupModel.findById(groupId),
    GroupMemberModel.findOne({ groupId, userId, status: 'active' }),
  ]);

  if (!group) {
    throw new NotFoundError('Group not found');
  }
  if (!membership) {
    throw new ForbiddenError('You are not an active member of this group');
  }
  return { group, membership };
}

export async function assertGroupAdmin(groupId: string, userId: string) {
  const ctx = await assertGroupAccess(groupId, userId);
  if (ctx.membership.role !== 'admin') {
    throw new ForbiddenError('Group admin permission required');
  }
  return ctx;
}

export function assertGroupIsActive(group: IGroup) {
  if (group.status === 'archived' || group.isArchived) {
    throw new BadRequestError('Archived groups are read-only');
  }
}

async function buildGroupMembersDTO(groupId: string): Promise<GroupMemberDTO[]> {
  const members = await GroupMemberModel.find({ groupId, status: 'active' })
    .sort({ role: 1, joinedAt: 1 })
    .lean();
  const userIds = members.map((m) => m.userId);
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select('_id fullName email')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));

  return members.map((m) => {
    const u = userMap.get(m.userId.toString());
    return {
      id: m._id.toString(),
      groupId: m.groupId.toString(),
      userId: m.userId.toString(),
      fullName: u?.fullName ?? 'Member',
      email: u?.email ?? '',
      role: m.role,
      status: m.status,
      joinedAt: m.joinedAt.toISOString(),
    };
  });
}

export const groupService = {
  async createGroup(
    userId: string,
    input: {
      name: string;
      description?: string;
      imageUrl?: string;
      category: GroupCategory;
      currency: CurrencyCode;
    }
  ): Promise<GroupDTO> {
    const group = await runWithTransaction(async (session) => {
      const [created] = await GroupModel.create(
        [
          {
            name: input.name.trim(),
            description: input.description,
            imageUrl: input.imageUrl,
            category: input.category,
            currency: input.currency,
            createdByUserId: userId,
            status: 'active',
            isArchived: false,
          },
        ],
        { session: session ?? undefined }
      );

      await GroupMemberModel.create(
        [
          {
            groupId: created._id,
            userId,
            role: 'admin',
            status: 'active',
            joinedAt: new Date(),
          },
        ],
        { session: session ?? undefined }
      );

      await GroupAuditLogModel.create(
        [
          {
            groupId: created._id,
            actorUserId: userId,
            action: 'GROUP_CREATED',
            entityType: 'Group',
            entityId: created._id.toString(),
          },
        ],
        { session: session ?? undefined }
      );

      return created;
    });

    const members = await buildGroupMembersDTO(group._id.toString());
    return {
      id: group._id.toString(),
      name: group.name,
      description: group.description,
      imageUrl: group.imageUrl,
      category: group.category,
      currency: group.currency,
      status: group.status,
      createdByUserId: group.createdByUserId.toString(),
      members,
      memberCount: members.length,
      totalExpensesMinor: 0,
      myNetBalanceMinor: 0,
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
  },

  async listMyGroups(userId: string, includeArchived = false): Promise<GroupDTO[]> {
    const memberships = await GroupMemberModel.find({ userId, status: 'active' }).lean();
    if (memberships.length === 0) return [];

    const groupIds = memberships.map((m) => m.groupId);
    const groupFilter: Record<string, unknown> = { _id: { $in: groupIds } };
    if (!includeArchived) {
      groupFilter.status = 'active';
    }

    const groups = await GroupModel.find(groupFilter).sort({ updatedAt: -1 }).lean();
    if (groups.length === 0) return [];

    const visibleIds = groups.map((g) => g._id);
    const [allMembers, allExpenses, allSettlements] = await Promise.all([
      GroupMemberModel.find({ groupId: { $in: visibleIds }, status: 'active' }).lean(),
      GroupExpenseModel.find({ groupId: { $in: visibleIds }, isDeleted: false }).lean(),
      GroupSettlementModel.find({ groupId: { $in: visibleIds }, status: 'completed' }).lean(),
    ]);

    const userIds = Array.from(new Set(allMembers.map((m) => m.userId.toString())));
    const users = await UserModel.find({ _id: { $in: userIds } })
      .select('_id fullName email')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u]));

    return groups.map((g) => {
      const gId = g._id.toString();
      const gMembers = allMembers
        .filter((m) => m.groupId.toString() === gId)
        .map((m) => {
          const u = userMap.get(m.userId.toString());
          return {
            id: m._id.toString(),
            groupId: gId,
            userId: m.userId.toString(),
            fullName: u?.fullName ?? 'Member',
            email: u?.email ?? '',
            role: m.role,
            status: m.status,
            joinedAt: m.joinedAt.toISOString(),
          };
        });

      const gExpenses = allExpenses.filter((e) => e.groupId.toString() === gId);
      const gSettlements = allSettlements.filter((s) => s.groupId.toString() === gId);
      const totalExpensesMinor = gExpenses.reduce((acc, e) => acc + e.totalAmountMinor, 0);

      const balances = calculateGroupMemberBalances({
        members: gMembers.map((m) => ({ userId: m.userId, fullName: m.fullName })),
        expenses: gExpenses.map((e) => ({
          paidByUserId: e.paidByUserId.toString(),
          payers:
            e.payers && e.payers.length > 0
              ? e.payers.map((p) => ({
                  userId: p.userId.toString(),
                  amountMinor: p.amountMinor,
                }))
              : undefined,
          totalAmountMinor: e.totalAmountMinor,
          splits: e.splits.map((s) => ({
            userId: s.userId.toString(),
            shareMinor: s.shareMinor,
          })),
        })),
        settlements: gSettlements.map((s) => ({
          fromUserId: s.fromUserId.toString(),
          toUserId: s.toUserId.toString(),
          amountMinor: s.amountMinor,
        })),
      });

      const myBal = balances.find((b) => b.userId === userId)?.netBalanceMinor ?? 0;

      return {
        id: gId,
        name: g.name,
        description: g.description,
        imageUrl: g.imageUrl,
        category: g.category,
        currency: g.currency,
        status: g.status,
        createdByUserId: g.createdByUserId.toString(),
        members: gMembers,
        memberCount: gMembers.length,
        totalExpensesMinor,
        myNetBalanceMinor: myBal,
        createdAt: g.createdAt.toISOString(),
        updatedAt: g.updatedAt.toISOString(),
      };
    });
  },

  async getGroupDetails(groupId: string, userId: string): Promise<GroupDTO> {
    const { group } = await assertGroupAccess(groupId, userId);
    const [members, expenses] = await Promise.all([
      buildGroupMembersDTO(groupId),
      GroupExpenseModel.find({ groupId, isDeleted: false }).select('totalAmountMinor').lean(),
    ]);

    return {
      id: group._id.toString(),
      name: group.name,
      description: group.description,
      imageUrl: group.imageUrl,
      category: group.category,
      currency: group.currency,
      status: group.status,
      createdByUserId: group.createdByUserId.toString(),
      members,
      memberCount: members.length,
      totalExpensesMinor: expenses.reduce((acc, e) => acc + e.totalAmountMinor, 0),
      createdAt: group.createdAt.toISOString(),
      updatedAt: group.updatedAt.toISOString(),
    };
  },

  async updateGroup(
    groupId: string,
    userId: string,
    input: { name?: string; description?: string | null; category?: GroupCategory; imageUrl?: string | null }
  ): Promise<GroupDTO> {
    const { group } = await assertGroupAdmin(groupId, userId);
    assertGroupIsActive(group);

    if (input.name !== undefined) group.name = input.name.trim();
    if (input.description !== undefined) group.description = input.description ?? undefined;
    if (input.category !== undefined) group.category = input.category;
    if (input.imageUrl !== undefined) group.imageUrl = input.imageUrl ?? undefined;

    await group.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_UPDATED',
      entityType: 'Group',
      entityId: groupId,
    });

    return this.getGroupDetails(groupId, userId);
  },

  async archiveGroup(groupId: string, userId: string): Promise<GroupDTO> {
    const { group } = await assertGroupAdmin(groupId, userId);
    group.status = 'archived';
    group.isArchived = true;
    await group.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_ARCHIVED',
      entityType: 'Group',
      entityId: groupId,
    });
    return this.getGroupDetails(groupId, userId);
  },

  async restoreGroup(groupId: string, userId: string): Promise<GroupDTO> {
    const { group } = await assertGroupAdmin(groupId, userId);
    group.status = 'active';
    group.isArchived = false;
    await group.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_RESTORED',
      entityType: 'Group',
      entityId: groupId,
    });
    return this.getGroupDetails(groupId, userId);
  },

  async leaveGroup(groupId: string, userId: string): Promise<void> {
    const { membership } = await assertGroupAccess(groupId, userId);

    if (membership.role === 'admin') {
      const otherAdmins = await GroupMemberModel.countDocuments({
        groupId,
        status: 'active',
        role: 'admin',
        userId: { $ne: userId },
      });
      if (otherAdmins === 0) {
        throw new BadRequestError(
          'You are the last admin. Promote another member to admin before leaving.'
        );
      }
    }

    const netBalance = await this.computeSingleMemberNetBalance(groupId, userId);
    if (netBalance !== 0) {
      throw new ConflictError(
        'Cannot leave group with an unsettled balance. Please settle your dues first.'
      );
    }

    membership.status = 'left';
    await membership.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'MEMBER_LEFT',
      entityType: 'GroupMember',
      entityId: membership._id.toString(),
    });
  },

  async deleteGroup(groupId: string, userId: string): Promise<void> {
    await assertGroupAdmin(groupId, userId);
    const [expenseCount, settlementCount] = await Promise.all([
      GroupExpenseModel.countDocuments({ groupId, isDeleted: false }),
      GroupSettlementModel.countDocuments({ groupId, status: 'completed' }),
    ]);

    if (expenseCount > 0 || settlementCount > 0) {
      throw new ConflictError(
        'Cannot delete a group with active expenses or settlements. Archive it instead.'
      );
    }

    await runWithTransaction(async (session) => {
      await GroupMemberModel.deleteMany({ groupId }, { session: session ?? undefined });
      await GroupModel.deleteOne({ _id: groupId }, { session: session ?? undefined });
    });
  },

  async listMembers(groupId: string, userId: string): Promise<GroupMemberDTO[]> {
    await assertGroupAccess(groupId, userId);
    return buildGroupMembersDTO(groupId);
  },

  async updateMemberRole(
    groupId: string,
    adminUserId: string,
    memberId: string,
    role: 'admin' | 'member'
  ): Promise<GroupMemberDTO[]> {
    const { group } = await assertGroupAdmin(groupId, adminUserId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(memberId)) {
      throw new BadRequestError('Invalid member ID');
    }

    const member = await GroupMemberModel.findOne({ _id: memberId, groupId, status: 'active' });
    if (!member) {
      throw new NotFoundError('Active group member not found');
    }

    if (member.role === 'admin' && role === 'member') {
      const otherAdmins = await GroupMemberModel.countDocuments({
        groupId,
        status: 'active',
        role: 'admin',
        _id: { $ne: member._id },
      });
      if (otherAdmins === 0) {
        throw new BadRequestError('Group must have at least one active admin');
      }
    }

    member.role = role;
    await member.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: adminUserId,
      action: 'MEMBER_ROLE_UPDATED',
      entityType: 'GroupMember',
      entityId: memberId,
      after: { role },
    });

    return buildGroupMembersDTO(groupId);
  },

  async removeMember(groupId: string, adminUserId: string, memberId: string): Promise<void> {
    const { group } = await assertGroupAdmin(groupId, adminUserId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(memberId)) {
      throw new BadRequestError('Invalid member ID');
    }

    const member = await GroupMemberModel.findOne({ _id: memberId, groupId, status: 'active' });
    if (!member) {
      throw new NotFoundError('Active group member not found');
    }

    if (member.role === 'admin') {
      const otherAdmins = await GroupMemberModel.countDocuments({
        groupId,
        status: 'active',
        role: 'admin',
        _id: { $ne: member._id },
      });
      if (otherAdmins === 0) {
        throw new BadRequestError('Cannot remove the last admin from the group');
      }
    }

    const netBalance = await this.computeSingleMemberNetBalance(groupId, member.userId.toString());
    if (netBalance !== 0) {
      throw new ConflictError(
        'Cannot remove a member with an outstanding balance. Settle obligations first.'
      );
    }

    member.status = 'removed';
    await member.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: adminUserId,
      action: 'MEMBER_REMOVED',
      entityType: 'GroupMember',
      entityId: memberId,
    });
  },

  async computeSingleMemberNetBalance(groupId: string, targetUserId: string): Promise<number> {
    const [members, expenses, settlements] = await Promise.all([
      GroupMemberModel.find({ groupId }).lean(),
      GroupExpenseModel.find({ groupId, isDeleted: false }).lean(),
      GroupSettlementModel.find({ groupId, status: 'completed' }).lean(),
    ]);

    const balances = calculateGroupMemberBalances({
      members: members.map((m) => ({ userId: m.userId.toString(), fullName: '' })),
      expenses: expenses.map((e) => ({
        paidByUserId: e.paidByUserId.toString(),
        payers:
          e.payers && e.payers.length > 0
            ? e.payers.map((p) => ({
                userId: p.userId.toString(),
                amountMinor: p.amountMinor,
              }))
            : undefined,
        totalAmountMinor: e.totalAmountMinor,
        splits: e.splits.map((s) => ({
          userId: s.userId.toString(),
          shareMinor: s.shareMinor,
        })),
      })),
      settlements: settlements.map((s) => ({
        fromUserId: s.fromUserId.toString(),
        toUserId: s.toUserId.toString(),
        amountMinor: s.amountMinor,
      })),
    });

    return balances.find((b) => b.userId === targetUserId)?.netBalanceMinor ?? 0;
  },

  async getAuditLogs(groupId: string, userId: string): Promise<GroupAuditLogDTO[]> {
    await assertGroupAccess(groupId, userId);
    const logs = await GroupAuditLogModel.find({ groupId }).sort({ createdAt: -1 }).limit(50).lean();
    const actorIds = Array.from(new Set(logs.map((l) => l.actorUserId.toString())));
    const users = await UserModel.find({ _id: { $in: actorIds } })
      .select('_id fullName')
      .lean();
    const userMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

    return logs.map((l) => ({
      id: l._id.toString(),
      groupId: l.groupId.toString(),
      actorUserId: l.actorUserId.toString(),
      actorName: userMap.get(l.actorUserId.toString()),
      action: l.action,
      entityType: l.entityType,
      entityId: l.entityId,
      createdAt: l.createdAt.toISOString(),
    }));
  },
};
