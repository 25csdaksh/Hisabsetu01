import mongoose from 'mongoose';
import {
  calculateGroupMemberBalances,
  calculateGroupSplits,
  calculateSuggestedSettlements,
  type SplitParticipantInput,
} from '@hisabsetu/calculations';
import type { SplitMethod } from '@hisabsetu/constants';
import type {
  GroupExpenseDTO,
  GroupMemberBalanceDTO,
  GroupSettlementDTO,
  GroupSummaryDTO,
  PaginatedResponse,
} from '@hisabsetu/shared';
import {
  GroupAuditLogModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupSettlementModel,
  UserModel,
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
  const payers =
    e.payers && e.payers.length > 0
      ? e.payers.map((p) => ({
          userId: p.userId.toString(),
          userName: userNameMap.get(p.userId.toString()),
          paidMinor: p.paidMinor,
        }))
      : [
          {
            userId: e.paidByUserId.toString(),
            userName: userNameMap.get(e.paidByUserId.toString()),
            paidMinor: e.totalAmountMinor,
          },
        ];

  return {
    id: e._id.toString(),
    groupId: e.groupId.toString(),
    title: e.title,
    totalAmountMinor: e.totalAmountMinor,
    currency: e.currency,
    paidByUserId: e.paidByUserId.toString(),
    paidByName: userNameMap.get(e.paidByUserId.toString()),
    payers,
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

function normalizeAndValidatePayers(
  totalAmountMinor: number,
  payersInput: Array<{ userId: string; paidMinor: number }> | undefined,
  fallbackPaidByUserId: string | undefined,
  activeUserIds: Set<string>
): Array<{ userId: string; paidMinor: number }> {
  const normalized =
    payersInput && payersInput.length > 0
      ? payersInput
      : fallbackPaidByUserId
        ? [{ userId: fallbackPaidByUserId, paidMinor: totalAmountMinor }]
        : [];

  if (normalized.length === 0) {
    throw new BadRequestError('At least one payer is required');
  }

  const seen = new Set<string>();
  let paidSum = 0;
  for (const p of normalized) {
    if (seen.has(p.userId)) {
      throw new BadRequestError(`Duplicate payer contribution for member ${p.userId}`);
    }
    seen.add(p.userId);
    if (!activeUserIds.has(p.userId)) {
      throw new BadRequestError('Every payer must be an active member of this group');
    }
    if (!Number.isInteger(p.paidMinor) || p.paidMinor <= 0) {
      throw new BadRequestError('Every payer contribution must be a positive integer');
    }
    paidSum += p.paidMinor;
  }

  if (paidSum !== totalAmountMinor) {
    throw new BadRequestError(
      `Total paid (${paidSum}) does not match expense total (${totalAmountMinor})`
    );
  }

  return normalized;
}

export const groupLedgerService = {
  async createExpense(
    groupId: string,
    userId: string,
    input: {
      title: string;
      totalAmountMinor: number;
      paidByUserId?: string;
      payers?: Array<{ userId: string; paidMinor: number }>;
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
    const validatedPayers = normalizeAndValidatePayers(
      input.totalAmountMinor,
      input.payers,
      input.paidByUserId,
      activeUserIds
    );
    const primaryPayerId = validatedPayers[0].userId;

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
      payers: validatedPayers.map((p) => ({
        userId: new mongoose.Types.ObjectId(p.userId),
        paidMinor: p.paidMinor,
      })),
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
      filter.$or = [{ paidByUserId: query.paidBy }, { 'payers.userId': query.paidBy }];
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
      payers: Array<{ userId: string; paidMinor: number }>;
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

    const existingPayers =
      existing.payers && existing.payers.length > 0
        ? existing.payers.map((p) => ({
            userId: p.userId.toString(),
            paidMinor: p.paidMinor,
          }))
        : undefined;

    const nextPayers = normalizeAndValidatePayers(
      nextTotal,
      input.payers ??
        (input.paidByUserId
          ? [{ userId: input.paidByUserId, paidMinor: nextTotal }]
          : existingPayers),
      input.paidByUserId ?? existing.paidByUserId.toString(),
      activeUserIds
    );
    const nextPaidBy = nextPayers[0].userId;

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
    existing.payers = nextPayers.map((p) => ({
      userId: new mongoose.Types.ObjectId(p.userId),
      paidMinor: p.paidMinor,
    }));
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
        totalAmountMinor: e.totalAmountMinor,
        payers:
          e.payers && e.payers.length > 0
            ? e.payers.map((p) => ({
                userId: p.userId.toString(),
                paidMinor: p.paidMinor,
              }))
            : undefined,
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

    return {
      groupId,
      currency: group.currency,
      totalExpensesMinor: Number(expenseStats[0]?.total ?? 0),
      expenseCount: Number(expenseStats[0]?.count ?? 0),
      totalSettlementsMinor: Number(settlementStats[0]?.total ?? 0),
      settlementCount: Number(settlementStats[0]?.count ?? 0),
      outstandingTotalMinor,
      balances,
      suggestions,
    };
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
};
