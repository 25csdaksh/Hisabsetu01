import mongoose from 'mongoose';
import {
  calculateGroupMemberBalances,
  calculateGroupSplits,
  calculateSuggestedSettlements,
  fromMinorUnits,
  type SplitParticipantInput,
} from '@hisabsetu/calculations';
import type { SplitMethod } from '@hisabsetu/constants';
import type {
  GroupExpenseDTO,
  GroupMemberBalanceDTO,
  GroupSettlementDTO,
  GroupSummaryDTO,
  PaginatedResponse,
  SuggestedSettlementDTO,
} from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import {
  GroupAuditLogModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupSettlementModel,
  UserModel,
  UserProfileModel,
  WalletModel,
  type IGroupExpense,
  type IGroupSettlement,
} from '../models/index.js';
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.js';
import { assertGroupAccess, assertGroupIsActive } from './group.service.js';
import { notificationService } from './notification.service.js';

function toExpenseDTO(
  e: IGroupExpense,
  userNameMap: Map<string, string>
): GroupExpenseDTO {
  return {
    id: e._id.toString(),
    groupId: e.groupId.toString(),
    title: e.title,
    totalAmountMinor: e.totalAmountMinor,
    currency: e.currency,
    paidByUserId: e.paidByUserId.toString(),
    paidByName: userNameMap.get(e.paidByUserId.toString()),
    payers:
      e.payers && e.payers.length > 0
        ? e.payers.map((p) => ({
            userId: p.userId.toString(),
            userName: userNameMap.get(p.userId.toString()),
            amountMinor: p.amountMinor,
          }))
        : [
            {
              userId: e.paidByUserId.toString(),
              userName: userNameMap.get(e.paidByUserId.toString()),
              amountMinor: e.totalAmountMinor,
            },
          ],
    category: e.category,
    description: e.description,
    notes: e.notes,
    expenseDate: e.expenseDate.toISOString(),
    splitMethod: e.splitMethod,
    splits: e.splits.map((s) => ({
      userId: s.userId.toString(),
      userName: userNameMap.get(s.userId.toString()),
      shareMinor: s.shareMinor,
      percentage: s.percentage,
      shares: s.shares,
    })),
    status: e.status,
    createdByUserId: e.createdByUserId.toString(),
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

function toSettlementDTO(
  s: IGroupSettlement,
  userNameMap: Map<string, string>
): GroupSettlementDTO {
  return {
    id: s._id.toString(),
    groupId: s.groupId.toString(),
    fromUserId: s.fromUserId.toString(),
    fromUserName: userNameMap.get(s.fromUserId.toString()),
    toUserId: s.toUserId.toString(),
    toUserName: userNameMap.get(s.toUserId.toString()),
    amountMinor: s.amountMinor,
    currency: s.currency,
    status: s.status,
    paymentMethod: s.paymentMethod,
    walletId: s.walletId?.toString(),
    upiId: s.upiId,
    upiRef: s.upiRef,
    paymentStatus: s.paymentStatus,
    isUserConfirmed: s.isUserConfirmed,
    notes: s.notes,
    settledAt: s.settledAt.toISOString(),
    createdByUserId: s.recordedByUserId.toString(),
    createdAt: s.createdAt.toISOString(),
  };
}

async function getGroupMemberNameMap(groupId: string) {
  const members = await GroupMemberModel.find({ groupId }).lean();
  const userIds = members.map((m) => m.userId);
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select('_id fullName')
    .lean();
  const nameMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));
  const activeUserIds = new Set(
    members.filter((m) => m.status === 'active').map((m) => m.userId.toString())
  );
  return { members, nameMap, activeUserIds };
}

export const groupLedgerService = {
  async createExpense(
    groupId: string,
    userId: string,
    input: {
      title: string;
      totalAmountMinor: number;
      paidByUserId?: string;
      payers?: Array<{ userId: string; amountMinor: number }>;
      category: string;
      description?: string;
      notes?: string;
      expenseDate: string;
      splitMethod: SplitMethod;
      participants: SplitParticipantInput[];
      idempotencyKey?: string;
    }
  ): Promise<GroupExpenseDTO> {
    const { group } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (input.idempotencyKey) {
      const existing = await GroupExpenseModel.findOne({
        groupId,
        createdByUserId: userId,
        idempotencyKey: input.idempotencyKey,
        isDeleted: false,
      });
      if (existing) {
        const { nameMap } = await getGroupMemberNameMap(groupId);
        return toExpenseDTO(existing, nameMap);
      }
    }

    const { nameMap, activeUserIds } = await getGroupMemberNameMap(groupId);

    // Resolve and validate payers (multi-payer or legacy single-payer)
    const normalizedPayers: Array<{ userId: string; amountMinor: number }> =
      input.payers && input.payers.length > 0
        ? input.payers
        : input.paidByUserId
          ? [{ userId: input.paidByUserId, amountMinor: input.totalAmountMinor }]
          : [];

    if (normalizedPayers.length === 0) {
      throw new BadRequestError('At least one payer is required');
    }

    const seenPayers = new Set<string>();
    let paidSum = 0;
    for (const p of normalizedPayers) {
      if (seenPayers.has(p.userId)) {
        throw new BadRequestError('Duplicate payer in payers list');
      }
      seenPayers.add(p.userId);
      if (!activeUserIds.has(p.userId)) {
        throw new BadRequestError(`Payer ${p.userId} must be an active member of this group`);
      }
      if (!Number.isInteger(p.amountMinor) || p.amountMinor <= 0) {
        throw new BadRequestError('Each payer amount must be a positive integer in minor units');
      }
      paidSum += p.amountMinor;
    }

    if (paidSum !== input.totalAmountMinor) {
      throw new BadRequestError(
        `Total paid by payers (${paidSum}) must equal total expense amount (${input.totalAmountMinor})`
      );
    }

    // Primary payer (largest contributor) stored in paidByUserId for backward compatibility
    const primaryPayerId = [...normalizedPayers].sort((a, b) => b.amountMinor - a.amountMinor)[0]
      .userId;

    for (const p of input.participants) {
      if (!activeUserIds.has(p.userId)) {
        throw new BadRequestError(`Participant ${p.userId} is not an active member of this group`);
      }
    }

    const expenseDate = new Date(input.expenseDate);
    if (Number.isNaN(expenseDate.getTime())) {
      throw new BadRequestError('Invalid expense date');
    }

    let computedSplits;
    try {
      computedSplits = calculateGroupSplits(
        input.totalAmountMinor,
        input.splitMethod,
        input.participants
      );
    } catch (err) {
      throw new BadRequestError(err instanceof Error ? err.message : 'Invalid expense split');
    }

    const created = await GroupExpenseModel.create({
      groupId,
      title: input.title.trim(),
      totalAmountMinor: input.totalAmountMinor,
      currency: group.currency,
      paidByUserId: primaryPayerId,
      payers: normalizedPayers,
      category: input.category,
      description: input.description,
      notes: input.notes,
      expenseDate,
      splitMethod: input.splitMethod,
      splits: computedSplits,
      status: 'active',
      createdByUserId: userId,
      idempotencyKey: input.idempotencyKey,
    });

    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_EXPENSE_CREATED',
      entityType: 'GroupExpense',
      entityId: created._id.toString(),
      after: { totalAmountMinor: created.totalAmountMinor, splitMethod: created.splitMethod },
    });

    for (const p of input.participants) {
      if (p.userId !== userId) {
        void notificationService
          .notifyUser({
            userId: p.userId,
            type: 'group_expense_added',
            title: `New expense in ${group.name}`,
            message: `${nameMap.get(userId) ?? 'A member'} added "${created.title}".`,
            actionUrl: `/groups/${groupId}/expenses`,
            idempotencyKey: `grp_exp_notif_${created._id.toString()}_${p.userId}`,
          })
          .catch(() => undefined);
      }
    }

    return toExpenseDTO(created, nameMap);
  },

  async listExpenses(
    groupId: string,
    userId: string,
    query: {
      page: number;
      limit: number;
      category?: string;
      paidBy?: string;
      member?: string;
      splitMethod?: SplitMethod;
      startDate?: string;
      endDate?: string;
      minAmountMinor?: number;
      maxAmountMinor?: number;
      search?: string;
      sortBy: 'expenseDate' | 'totalAmountMinor' | 'createdAt';
      sortOrder: 'asc' | 'desc';
    }
  ): Promise<PaginatedResponse<GroupExpenseDTO>> {
    await assertGroupAccess(groupId, userId);

    const filter: Record<string, unknown> = { groupId, isDeleted: false };
    if (query.category) filter.category = query.category;
    if (query.splitMethod) filter.splitMethod = query.splitMethod;
    if (query.paidBy && mongoose.isValidObjectId(query.paidBy)) {
      filter.paidByUserId = query.paidBy;
    }
    if (query.member && mongoose.isValidObjectId(query.member)) {
      filter['splits.userId'] = query.member;
    }
    if (query.startDate || query.endDate) {
      const df: Record<string, Date> = {};
      if (query.startDate) df.$gte = new Date(query.startDate);
      if (query.endDate) {
        const e = new Date(query.endDate);
        if (query.endDate.length <= 10) e.setUTCHours(23, 59, 59, 999);
        df.$lte = e;
      }
      filter.expenseDate = df;
    }
    if (query.minAmountMinor !== undefined || query.maxAmountMinor !== undefined) {
      const af: Record<string, number> = {};
      if (query.minAmountMinor !== undefined) af.$gte = query.minAmountMinor;
      if (query.maxAmountMinor !== undefined) af.$lte = query.maxAmountMinor;
      filter.totalAmountMinor = af;
    }
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [{ title: regex }, { description: regex }, { category: regex }];
    }

    const skip = (query.page - 1) * query.limit;
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [expenses, total, { nameMap }] = await Promise.all([
      GroupExpenseModel.find(filter)
        .sort({ [query.sortBy]: sortDir, _id: sortDir })
        .skip(skip)
        .limit(query.limit),
      GroupExpenseModel.countDocuments(filter),
      getGroupMemberNameMap(groupId),
    ]);

    return {
      items: expenses.map((e) => toExpenseDTO(e, nameMap)),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getExpense(groupId: string, userId: string, expenseId: string): Promise<GroupExpenseDTO> {
    await assertGroupAccess(groupId, userId);
    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }
    const expense = await GroupExpenseModel.findOne({ _id: expenseId, groupId, isDeleted: false });
    if (!expense) throw new NotFoundError('Group expense not found');
    const { nameMap } = await getGroupMemberNameMap(groupId);
    return toExpenseDTO(expense, nameMap);
  },

  async updateExpense(
    groupId: string,
    userId: string,
    expenseId: string,
    input: Partial<{
      title: string;
      totalAmountMinor: number;
      paidByUserId: string;
      category: string;
      description: string;
      notes: string;
      expenseDate: string;
      splitMethod: SplitMethod;
      participants: SplitParticipantInput[];
    }>
  ): Promise<GroupExpenseDTO> {
    const { group, membership } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }
    const existing = await GroupExpenseModel.findOne({ _id: expenseId, groupId, isDeleted: false });
    if (!existing) throw new NotFoundError('Group expense not found');

    if (membership.role !== 'admin' && existing.createdByUserId.toString() !== userId) {
      throw new ForbiddenError('Only the expense creator or a group admin can edit this expense');
    }

    const { nameMap, activeUserIds } = await getGroupMemberNameMap(groupId);
    const nextTotal = input.totalAmountMinor ?? existing.totalAmountMinor;
    const nextSplitMethod = input.splitMethod ?? existing.splitMethod;
    const nextPaidBy = input.paidByUserId ?? existing.paidByUserId.toString();

    if (!activeUserIds.has(nextPaidBy)) {
      throw new BadRequestError('Payer must be an active member');
    }

    const nextParticipants: SplitParticipantInput[] =
      input.participants ??
      existing.splits.map((s) => ({
        userId: s.userId.toString(),
        exactMinor: s.shareMinor,
        percentage: s.percentage,
        shares: s.shares,
      }));

    for (const p of nextParticipants) {
      if (!activeUserIds.has(p.userId)) {
        throw new BadRequestError('All participants must be active group members');
      }
    }

    let computedSplits;
    try {
      computedSplits = calculateGroupSplits(nextTotal, nextSplitMethod, nextParticipants);
    } catch (err) {
      throw new BadRequestError(err instanceof Error ? err.message : 'Invalid split');
    }

    const before = { totalAmountMinor: existing.totalAmountMinor, splitMethod: existing.splitMethod };

    if (input.title !== undefined) existing.title = input.title.trim();
    if (input.category !== undefined) existing.category = input.category;
    if (input.description !== undefined) existing.description = input.description;
    if (input.notes !== undefined) existing.notes = input.notes;
    if (input.expenseDate !== undefined) {
      const d = new Date(input.expenseDate);
      if (Number.isNaN(d.getTime())) throw new BadRequestError('Invalid expense date');
      existing.expenseDate = d;
    }

    existing.totalAmountMinor = nextTotal;
    existing.paidByUserId = new mongoose.Types.ObjectId(nextPaidBy);
    existing.splitMethod = nextSplitMethod;
    existing.splits = computedSplits.map((s) => ({
      userId: new mongoose.Types.ObjectId(s.userId),
      shareMinor: s.shareMinor,
      percentage: s.percentage,
      shares: s.shares,
    }));
    existing.updatedByUserId = new mongoose.Types.ObjectId(userId);

    await existing.save();
    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_EXPENSE_UPDATED',
      entityType: 'GroupExpense',
      entityId: expenseId,
      before,
      after: { totalAmountMinor: existing.totalAmountMinor, splitMethod: existing.splitMethod },
    });

    return toExpenseDTO(existing, nameMap);
  },

  async deleteExpense(groupId: string, userId: string, expenseId: string): Promise<void> {
    const { group, membership } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }
    const existing = await GroupExpenseModel.findOne({ _id: expenseId, groupId, isDeleted: false });
    if (!existing) throw new NotFoundError('Group expense not found');

    if (membership.role !== 'admin' && existing.createdByUserId.toString() !== userId) {
      throw new ForbiddenError('Only the expense creator or a group admin can delete this expense');
    }

    existing.isDeleted = true;
    existing.status = 'deleted';
    existing.updatedByUserId = new mongoose.Types.ObjectId(userId);
    await existing.save();

    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_EXPENSE_DELETED',
      entityType: 'GroupExpense',
      entityId: expenseId,
      before: { totalAmountMinor: existing.totalAmountMinor },
    });
  },

  async getBalances(groupId: string, userId: string): Promise<GroupMemberBalanceDTO[]> {
    await assertGroupAccess(groupId, userId);
    const [{ members, nameMap }, expenses, settlements] = await Promise.all([
      getGroupMemberNameMap(groupId),
      GroupExpenseModel.find({ groupId, isDeleted: false }).lean(),
      GroupSettlementModel.find({ groupId, status: 'completed' }).lean(),
    ]);

    return calculateGroupMemberBalances({
      members: members.map((m) => ({
        userId: m.userId.toString(),
        fullName: nameMap.get(m.userId.toString()) ?? 'Member',
      })),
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
  },

  async getSummary(groupId: string, userId: string): Promise<GroupSummaryDTO> {
    const { group } = await assertGroupAccess(groupId, userId);
    const [balances, expenseStats, settlementStats] = await Promise.all([
      this.getBalances(groupId, userId),
      GroupExpenseModel.aggregate([
        { $match: { groupId: new mongoose.Types.ObjectId(groupId), isDeleted: false } },
        { $group: { _id: null, total: { $sum: '$totalAmountMinor' }, count: { $sum: 1 } } },
      ]),
      GroupSettlementModel.aggregate([
        { $match: { groupId: new mongoose.Types.ObjectId(groupId), status: 'completed' } },
        { $group: { _id: null, total: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
      ]),
    ]);

    const suggestions = calculateSuggestedSettlements(balances);
    const outstandingTotalMinor = suggestions.reduce((acc, s) => acc + s.amountMinor, 0);
    const enrichedSuggestions = await this.enrichSuggestionsWithUpi(suggestions, userId);

    return {
      groupId,
      currency: group.currency,
      totalExpensesMinor: Number(expenseStats[0]?.total ?? 0),
      expenseCount: Number(expenseStats[0]?.count ?? 0),
      totalSettlementsMinor: Number(settlementStats[0]?.total ?? 0),
      settlementCount: Number(settlementStats[0]?.count ?? 0),
      outstandingTotalMinor,
      balances,
      suggestions: enrichedSuggestions,
    };
  },

  async enrichSuggestionsWithUpi(
    suggestions: SuggestedSettlementDTO[],
    currentUserId: string
  ): Promise<SuggestedSettlementDTO[]> {
    // Privacy rule: only expose recipient UPI ID when currentUserId owes that recipient
    const myPayeeIds = Array.from(
      new Set(suggestions.filter((s) => s.fromUserId === currentUserId).map((s) => s.toUserId))
    );
    if (myPayeeIds.length === 0) return suggestions;

    const profiles = await UserProfileModel.find({
      userId: { $in: myPayeeIds },
      upiId: { $exists: true, $ne: '' },
    })
      .select('userId upiId upiDisplayName')
      .lean();
    const profileMap = new Map(
      profiles.map((p) => [
        p.userId.toString(),
        { upiId: p.upiId, upiDisplayName: p.upiDisplayName },
      ])
    );

    return suggestions.map((s) => {
      if (s.fromUserId !== currentUserId) return s;
      const p = profileMap.get(s.toUserId);
      if (!p?.upiId) return s;
      return {
        ...s,
        toUserUpiId: p.upiId,
        toUserUpiDisplayName: p.upiDisplayName,
      };
    });
  },

  async createSettlement(
    groupId: string,
    userId: string,
    input: {
      fromUserId: string;
      toUserId: string;
      amountMinor: number;
      notes?: string;
      settledAt?: string;
      idempotencyKey?: string;
    }
  ): Promise<GroupSettlementDTO> {
    const { group } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (input.fromUserId === input.toUserId) {
      throw new BadRequestError('Payer and receiver cannot be the same member');
    }

    if (input.idempotencyKey) {
      const existing = await GroupSettlementModel.findOne({
        groupId,
        recordedByUserId: userId,
        idempotencyKey: input.idempotencyKey,
        status: 'completed',
      });
      if (existing) {
        const { nameMap } = await getGroupMemberNameMap(groupId);
        return toSettlementDTO(existing, nameMap);
      }
    }

    const { nameMap, activeUserIds } = await getGroupMemberNameMap(groupId);
    if (!activeUserIds.has(input.fromUserId) || !activeUserIds.has(input.toUserId)) {
      throw new BadRequestError('Both settlement participants must be active group members');
    }

    const balances = await this.getBalances(groupId, userId);
    const fromBal = balances.find((b) => b.userId === input.fromUserId);
    const toBal = balances.find((b) => b.userId === input.toUserId);

    if (!fromBal || fromBal.amountOwedMinor <= 0) {
      throw new BadRequestError('Paying member does not owe any outstanding balance');
    }
    if (!toBal || toBal.amountToReceiveMinor <= 0) {
      throw new BadRequestError('Receiving member is not owed any balance');
    }
    if (input.amountMinor > fromBal.amountOwedMinor) {
      throw new BadRequestError('Settlement amount exceeds what the member owes');
    }
    if (input.amountMinor > toBal.amountToReceiveMinor) {
      throw new BadRequestError('Settlement amount exceeds what the receiver is owed');
    }

    const settledAt = input.settledAt ? new Date(input.settledAt) : new Date();
    if (Number.isNaN(settledAt.getTime())) {
      throw new BadRequestError('Invalid settlement date');
    }

    const created = await GroupSettlementModel.create({
      groupId,
      fromUserId: input.fromUserId,
      toUserId: input.toUserId,
      amountMinor: input.amountMinor,
      currency: group.currency,
      status: 'completed',
      notes: input.notes,
      settledAt,
      recordedByUserId: userId,
      idempotencyKey: input.idempotencyKey,
    });

    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_SETTLEMENT_RECORDED',
      entityType: 'GroupSettlement',
      entityId: created._id.toString(),
      after: {
        fromUserId: input.fromUserId,
        toUserId: input.toUserId,
        amountMinor: input.amountMinor,
      },
    });

    return toSettlementDTO(created, nameMap);
  },

  async listSettlements(groupId: string, userId: string): Promise<GroupSettlementDTO[]> {
    await assertGroupAccess(groupId, userId);
    const [settlements, { nameMap }] = await Promise.all([
      GroupSettlementModel.find({ groupId }).sort({ settledAt: -1, _id: -1 }),
      getGroupMemberNameMap(groupId),
    ]);
    return settlements.map((s) => toSettlementDTO(s, nameMap));
  },

  async getSettlement(
    groupId: string,
    userId: string,
    settlementId: string
  ): Promise<GroupSettlementDTO> {
    await assertGroupAccess(groupId, userId);
    if (!mongoose.isValidObjectId(settlementId)) {
      throw new BadRequestError('Invalid settlement ID');
    }
    const settlement = await GroupSettlementModel.findOne({ _id: settlementId, groupId });
    if (!settlement) throw new NotFoundError('Settlement not found');
    const { nameMap } = await getGroupMemberNameMap(groupId);
    return toSettlementDTO(settlement, nameMap);
  },

  async reverseSettlement(
    groupId: string,
    userId: string,
    settlementId: string
  ): Promise<GroupSettlementDTO> {
    const { group, membership } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(settlementId)) {
      throw new BadRequestError('Invalid settlement ID');
    }
    const settlement = await GroupSettlementModel.findOne({
      _id: settlementId,
      groupId,
      status: 'completed',
    });
    if (!settlement) throw new NotFoundError('Completed settlement not found');

    if (membership.role !== 'admin' && settlement.recordedByUserId.toString() !== userId) {
      throw new ForbiddenError('Only the settlement recorder or group admin can reverse it');
    }

    settlement.status = 'reversed';
    settlement.reversedAt = new Date();
    settlement.reversedByUserId = new mongoose.Types.ObjectId(userId);
    await settlement.save();

    await GroupAuditLogModel.create({
      groupId,
      actorUserId: userId,
      action: 'GROUP_SETTLEMENT_REVERSED',
      entityType: 'GroupSettlement',
      entityId: settlementId,
    });

    const { nameMap } = await getGroupMemberNameMap(groupId);
    return toSettlementDTO(settlement, nameMap);
  },

  async initiateUpiSettlement(
    groupId: string,
    userId: string,
    input: {
      toUserId: string;
      amountMinor: number;
      walletId?: string | null;
      notes?: string;
      idempotencyKey?: string;
    }
  ): Promise<{
    settlement: GroupSettlementDTO;
    upiUri: string;
    recipientName: string;
    recipientUpiId: string;
  }> {
    const { group } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (input.toUserId === userId) {
      throw new BadRequestError('Cannot initiate a UPI settlement to yourself');
    }

    const { nameMap, activeUserIds } = await getGroupMemberNameMap(groupId);
    if (!activeUserIds.has(input.toUserId)) {
      throw new BadRequestError('Recipient must be an active member of this group');
    }

    const balances = await this.getBalances(groupId, userId);
    const myBal = balances.find((b) => b.userId === userId);
    const maxOwed = myBal ? Math.max(0, -myBal.netBalanceMinor) : 0;
    if (input.amountMinor > maxOwed) {
      throw new BadRequestError(
        `Amount exceeds your outstanding owed balance (${maxOwed} minor units)`
      );
    }

    const recipientProfile = await UserProfileModel.findOne({ userId: input.toUserId })
      .select('upiId upiDisplayName')
      .lean();
    if (!recipientProfile?.upiId) {
      throw new BadRequestError(
        'Recipient has not added a UPI ID yet. Ask them to add one in Settings.'
      );
    }

    // Validate optional wallet (never deduct on initiation!)
    let linkedWalletId: string | undefined;
    if (input.walletId) {
      if (!mongoose.isValidObjectId(input.walletId)) {
        throw new BadRequestError('Invalid wallet ID');
      }
      const wallet = await WalletModel.findOne({
        _id: input.walletId,
        userId,
        isArchived: false,
      }).lean();
      if (!wallet) {
        throw new NotFoundError('Selected wallet not found');
      }
      if (wallet.currency !== group.currency) {
        throw new BadRequestError(
          `Wallet currency (${wallet.currency}) must match settlement currency (${group.currency})`
        );
      }
      if (wallet.currentBalanceMinor < input.amountMinor) {
        throw new BadRequestError('Insufficient balance in selected wallet');
      }
      linkedWalletId = wallet._id.toString();
    }

    if (input.idempotencyKey) {
      const existing = await GroupSettlementModel.findOne({
        groupId,
        recordedByUserId: userId,
        idempotencyKey: input.idempotencyKey,
      });
      if (existing) {
        const recipientName =
          recipientProfile.upiDisplayName || nameMap.get(input.toUserId) || 'Recipient';
        const upiRef = existing.upiRef ?? `HS-${existing._id.toString().slice(-8).toUpperCase()}`;
        const amountStr = fromMinorUnits(existing.amountMinor, existing.currency).toFixed(2);
        const upiUri = `upi://pay?pa=${encodeURIComponent(recipientProfile.upiId)}&pn=${encodeURIComponent(recipientName)}&am=${encodeURIComponent(amountStr)}&cu=${encodeURIComponent(existing.currency)}&tr=${encodeURIComponent(upiRef)}&tn=${encodeURIComponent(`HisabSetu ${group.name}`)}`;
        return {
          settlement: toSettlementDTO(existing, nameMap),
          upiUri,
          recipientName,
          recipientUpiId: recipientProfile.upiId,
        };
      }
    }

    const upiRef = `HS-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const settlement = await GroupSettlementModel.create({
      groupId,
      fromUserId: userId,
      toUserId: input.toUserId,
      amountMinor: input.amountMinor,
      currency: group.currency,
      status: 'pending',
      paymentMethod: 'upi',
      walletId: linkedWalletId,
      upiId: recipientProfile.upiId,
      upiRef,
      paymentStatus: 'initiated',
      isUserConfirmed: false,
      notes: input.notes,
      recordedByUserId: userId,
      idempotencyKey: input.idempotencyKey,
    });

    const recipientName =
      recipientProfile.upiDisplayName || nameMap.get(input.toUserId) || 'Recipient';
    const amountStr = fromMinorUnits(input.amountMinor, group.currency).toFixed(2);
    const upiUri = `upi://pay?pa=${encodeURIComponent(recipientProfile.upiId)}&pn=${encodeURIComponent(recipientName)}&am=${encodeURIComponent(amountStr)}&cu=${encodeURIComponent(group.currency)}&tr=${encodeURIComponent(upiRef)}&tn=${encodeURIComponent(`HisabSetu ${group.name}`)}`;

    return {
      settlement: toSettlementDTO(settlement, nameMap),
      upiUri,
      recipientName,
      recipientUpiId: recipientProfile.upiId,
    };
  },

  async confirmUpiSettlement(
    groupId: string,
    userId: string,
    settlementId: string,
    outcome: 'paid' | 'failed' | 'cancelled'
  ): Promise<GroupSettlementDTO> {
    const { group } = await assertGroupAccess(groupId, userId);
    assertGroupIsActive(group);

    if (!mongoose.isValidObjectId(settlementId)) {
      throw new BadRequestError('Invalid settlement ID');
    }

    const existing = await GroupSettlementModel.findOne({ _id: settlementId, groupId });
    if (!existing) {
      throw new NotFoundError('Settlement attempt not found');
    }
    if (existing.fromUserId.toString() !== userId) {
      throw new ForbiddenError('Only the payer can confirm this UPI payment');
    }

    const { nameMap } = await getGroupMemberNameMap(groupId);

    // Idempotent: already confirmed as paid -> never deduct again
    if (existing.status === 'completed' && existing.paymentStatus === 'paid') {
      return toSettlementDTO(existing, nameMap);
    }
    if (existing.status !== 'pending') {
      throw new BadRequestError(`Settlement attempt is already ${existing.status}`);
    }

    if (outcome === 'failed' || outcome === 'cancelled') {
      existing.status = 'cancelled';
      existing.paymentStatus = outcome;
      await existing.save();
      return toSettlementDTO(existing, nameMap);
    }

    // Explicit user-reported paid confirmation: atomically complete settlement + optional wallet deduction
    const updated = await runWithTransaction(async (session) => {
      const opts = { session: session ?? undefined };
      const settled = await GroupSettlementModel.findOneAndUpdate(
        { _id: existing._id, status: 'pending' },
        {
          $set: {
            status: 'completed',
            paymentStatus: 'paid',
            isUserConfirmed: true,
            settledAt: new Date(),
          },
        },
        { new: true, ...opts }
      );
      if (!settled) {
        const current = await GroupSettlementModel.findById(existing._id).session(session ?? null);
        if (current && current.status === 'completed') return current;
        throw new BadRequestError('Settlement was already processed');
      }

      if (settled.walletId) {
        const walletUpdate = await WalletModel.findOneAndUpdate(
          {
            _id: settled.walletId,
            userId,
            isArchived: false,
            currency: settled.currency,
            currentBalanceMinor: { $gte: settled.amountMinor },
          },
          { $inc: { currentBalanceMinor: -settled.amountMinor } },
          { new: true, ...opts }
        );
        if (!walletUpdate) {
          throw new BadRequestError(
            'Insufficient wallet balance at confirmation time; wallet was not deducted.'
          );
        }
      }

      await GroupAuditLogModel.create(
        [
          {
            groupId,
            actorUserId: userId,
            action: 'GROUP_SETTLEMENT_CREATED',
            entityType: 'GroupSettlement',
            entityId: settled._id.toString(),
            after: {
              amountMinor: settled.amountMinor,
              paymentMethod: 'upi',
              walletDeducted: Boolean(settled.walletId),
              isUserConfirmed: true,
            },
          },
        ],
        opts
      );

      return settled;
    });

    return toSettlementDTO(updated, nameMap);
  },
};
