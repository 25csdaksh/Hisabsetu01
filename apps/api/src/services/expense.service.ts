import mongoose from 'mongoose';
import {
  calculateExpenseCreateDelta,
  calculateExpenseDeleteDelta,
  calculateExpenseEditDeltas,
} from '@hisabsetu/calculations';
import type { PaymentMethod } from '@hisabsetu/constants';
import type { ExpenseDTO, PaginatedResponse } from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import {
  AuditLogModel,
  ExpenseModel,
  WalletModel,
  type IExpense,
} from '../models/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { toWalletDTO } from './wallet.service.js';

export function toExpenseDTO(e: IExpense, walletName?: string): ExpenseDTO {
  return {
    id: e._id.toString(),
    userId: e.userId.toString(),
    walletId: e.walletId.toString(),
    walletName,
    title: e.title,
    amountMinor: e.amountMinor,
    currency: e.currency,
    category: e.category,
    subcategory: e.subcategory,
    transactionDate: e.transactionDate.toISOString(),
    transactionTime: e.transactionTime,
    paymentMethod: e.paymentMethod,
    description: e.description,
    notes: e.notes,
    tags: e.tags,
    location: e.location,
    attachmentIds: e.attachmentIds.map((id) => id.toString()),
    receiptId: e.receiptId?.toString(),
    createdAt: e.createdAt.toISOString(),
    updatedAt: e.updatedAt.toISOString(),
  };
}

function parseValidDate(dateStr: string): Date {
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) {
    throw new BadRequestError('Invalid transaction date');
  }
  return parsed;
}

export const expenseService = {
  async createExpense(
    userId: string,
    input: {
      walletId: string;
      title: string;
      amountMinor: number;
      category: string;
      subcategory?: string;
      transactionDate: string;
      transactionTime?: string;
      paymentMethod: PaymentMethod;
      description?: string;
      notes?: string;
      tags: string[];
      location?: string;
      attachmentIds: string[];
      receiptId?: string;
      idempotencyKey?: string;
    }
  ) {
    if (!mongoose.isValidObjectId(input.walletId)) {
      throw new BadRequestError('Invalid wallet ID');
    }

    if (input.idempotencyKey) {
      const existing = await ExpenseModel.findOne({
        userId,
        idempotencyKey: input.idempotencyKey,
        isDeleted: false,
      });
      if (existing) {
        const existingWallet = await WalletModel.findOne({ _id: existing.walletId, userId });
        return {
          expense: toExpenseDTO(existing, existingWallet?.name),
          wallet: existingWallet ? toWalletDTO(existingWallet) : null,
        };
      }
    }

    const wallet = await WalletModel.findOne({ _id: input.walletId, userId });
    if (!wallet) {
      throw new NotFoundError('Selected wallet not found');
    }
    if (wallet.isArchived || !wallet.isActive) {
      throw new BadRequestError('Cannot record an expense on an archived or inactive wallet');
    }

    const transactionDate = parseValidDate(input.transactionDate);
    const deltaMinor = calculateExpenseCreateDelta(input.amountMinor);

    const { expense, updatedWallet } = await runWithTransaction(async (session) => {
      const [created] = await ExpenseModel.create(
        [
          {
            userId,
            walletId: wallet._id,
            title: input.title.trim(),
            amountMinor: input.amountMinor,
            currency: wallet.currency,
            category: input.category.trim(),
            subcategory: input.subcategory?.trim(),
            transactionDate,
            transactionTime: input.transactionTime,
            paymentMethod: input.paymentMethod,
            description: input.description,
            notes: input.notes,
            tags: input.tags ?? [],
            location: input.location,
            attachmentIds: (input.attachmentIds ?? []).filter((id) => mongoose.isValidObjectId(id)),
            receiptId:
              input.receiptId && mongoose.isValidObjectId(input.receiptId)
                ? input.receiptId
                : undefined,
            idempotencyKey: input.idempotencyKey,
          },
        ],
        { session: session ?? undefined }
      );

      const nextWallet = await WalletModel.findOneAndUpdate(
        { _id: wallet._id, userId },
        { $inc: { currentBalanceMinor: deltaMinor } },
        { new: true, session: session ?? undefined }
      );

      await AuditLogModel.create(
        [
          {
            userId,
            action: 'EXPENSE_CREATED',
            resourceType: 'Expense',
            resourceId: created._id.toString(),
            metadata: {
              walletId: wallet._id.toString(),
              amountMinor: created.amountMinor,
              category: created.category,
            },
          },
        ],
        { session: session ?? undefined }
      );

      return { expense: created, updatedWallet: nextWallet ?? wallet };
    });

    return {
      expense: toExpenseDTO(expense, updatedWallet.name),
      wallet: toWalletDTO(updatedWallet),
    };
  },

  async listExpenses(
    userId: string,
    query: {
      page: number;
      limit: number;
      search?: string;
      category?: string;
      walletId?: string;
      paymentMethod?: PaymentMethod;
      startDate?: string;
      endDate?: string;
      sortBy: 'transactionDate' | 'amountMinor' | 'createdAt';
      sortOrder: 'asc' | 'desc';
    }
  ): Promise<PaginatedResponse<ExpenseDTO>> {
    const filter: Record<string, unknown> = { userId, isDeleted: false };

    if (query.category) filter.category = query.category;
    if (query.paymentMethod) filter.paymentMethod = query.paymentMethod;
    if (query.walletId) {
      if (!mongoose.isValidObjectId(query.walletId)) {
        throw new BadRequestError('Invalid walletId filter');
      }
      filter.walletId = query.walletId;
    }

    if (query.startDate || query.endDate) {
      const dateFilter: Record<string, Date> = {};
      if (query.startDate) dateFilter.$gte = parseValidDate(query.startDate);
      if (query.endDate) {
        const end = parseValidDate(query.endDate);
        if (query.endDate.length <= 10) {
          end.setUTCHours(23, 59, 59, 999);
        }
        dateFilter.$lte = end;
      }
      filter.transactionDate = dateFilter;
    }

    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      filter.$or = [{ title: regex }, { description: regex }, { category: regex }, { tags: regex }];
    }

    const skip = (query.page - 1) * query.limit;
    const sortDir = query.sortOrder === 'asc' ? 1 : -1;

    const [expenses, total, wallets] = await Promise.all([
      ExpenseModel.find(filter)
        .sort({ [query.sortBy]: sortDir, _id: sortDir })
        .skip(skip)
        .limit(query.limit),
      ExpenseModel.countDocuments(filter),
      WalletModel.find({ userId }).select('_id name').lean(),
    ]);

    const walletNameMap = new Map(wallets.map((w) => [w._id.toString(), w.name]));

    return {
      items: expenses.map((e) => toExpenseDTO(e, walletNameMap.get(e.walletId.toString()))),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getExpense(userId: string, expenseId: string): Promise<ExpenseDTO> {
    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }
    const expense = await ExpenseModel.findOne({ _id: expenseId, userId, isDeleted: false });
    if (!expense) {
      throw new NotFoundError('Expense not found');
    }
    const wallet = await WalletModel.findOne({ _id: expense.walletId, userId })
      .select('name')
      .lean();
    return toExpenseDTO(expense, wallet?.name);
  },

  async updateExpense(
    userId: string,
    expenseId: string,
    input: Partial<{
      walletId: string;
      title: string;
      amountMinor: number;
      category: string;
      subcategory: string;
      transactionDate: string;
      transactionTime: string;
      paymentMethod: PaymentMethod;
      description: string;
      notes: string;
      tags: string[];
      location: string;
    }>
  ) {
    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }

    const existing = await ExpenseModel.findOne({ _id: expenseId, userId, isDeleted: false });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    const oldWalletId = existing.walletId.toString();
    const newWalletId = input.walletId ?? oldWalletId;
    if (!mongoose.isValidObjectId(newWalletId)) {
      throw new BadRequestError('Invalid target wallet ID');
    }

    const targetWallet = await WalletModel.findOne({ _id: newWalletId, userId });
    if (!targetWallet) {
      throw new NotFoundError('Target wallet not found');
    }
    if (newWalletId !== oldWalletId && (targetWallet.isArchived || !targetWallet.isActive)) {
      throw new BadRequestError('Cannot move an expense to an archived or inactive wallet');
    }

    const oldAmountMinor = existing.amountMinor;
    const newAmountMinor = input.amountMinor ?? oldAmountMinor;
    const deltas = calculateExpenseEditDeltas({
      oldWalletId,
      newWalletId,
      oldAmountMinor,
      newAmountMinor,
    });

    if (input.title !== undefined) existing.title = input.title.trim();
    if (input.amountMinor !== undefined) existing.amountMinor = input.amountMinor;
    if (input.category !== undefined) existing.category = input.category.trim();
    if (input.subcategory !== undefined) existing.subcategory = input.subcategory.trim();
    if (input.transactionDate !== undefined) {
      existing.transactionDate = parseValidDate(input.transactionDate);
    }
    if (input.transactionTime !== undefined) existing.transactionTime = input.transactionTime;
    if (input.paymentMethod !== undefined) existing.paymentMethod = input.paymentMethod;
    if (input.description !== undefined) existing.description = input.description;
    if (input.notes !== undefined) existing.notes = input.notes;
    if (input.tags !== undefined) existing.tags = input.tags;
    if (input.location !== undefined) existing.location = input.location;
    if (newWalletId !== oldWalletId) {
      existing.walletId = targetWallet._id;
      existing.currency = targetWallet.currency;
    }

    await runWithTransaction(async (session) => {
      await existing.save({ session: session ?? undefined });

      for (const d of deltas) {
        await WalletModel.updateOne(
          { _id: d.walletId, userId },
          { $inc: { currentBalanceMinor: d.deltaMinor } },
          { session: session ?? undefined }
        );
      }

      await AuditLogModel.create(
        [
          {
            userId,
            action: 'EXPENSE_UPDATED',
            resourceType: 'Expense',
            resourceId: existing._id.toString(),
            metadata: { oldAmountMinor, newAmountMinor, oldWalletId, newWalletId },
          },
        ],
        { session: session ?? undefined }
      );
    });

    const refreshedWallet = await WalletModel.findOne({ _id: existing.walletId, userId });
    return {
      expense: toExpenseDTO(existing, refreshedWallet?.name),
      wallet: refreshedWallet ? toWalletDTO(refreshedWallet) : null,
    };
  },

  async deleteExpense(userId: string, expenseId: string): Promise<void> {
    if (!mongoose.isValidObjectId(expenseId)) {
      throw new BadRequestError('Invalid expense ID');
    }
    const existing = await ExpenseModel.findOne({ _id: expenseId, userId, isDeleted: false });
    if (!existing) {
      throw new NotFoundError('Expense not found');
    }

    const reversalDelta = calculateExpenseDeleteDelta(existing.amountMinor);

    await runWithTransaction(async (session) => {
      existing.isDeleted = true;
      existing.deletedAt = new Date();
      await existing.save({ session: session ?? undefined });

      await WalletModel.updateOne(
        { _id: existing.walletId, userId },
        { $inc: { currentBalanceMinor: reversalDelta } },
        { session: session ?? undefined }
      );

      await AuditLogModel.create(
        [
          {
            userId,
            action: 'EXPENSE_DELETED',
            resourceType: 'Expense',
            resourceId: existing._id.toString(),
            metadata: {
              walletId: existing.walletId.toString(),
              reversedAmountMinor: reversalDelta,
            },
          },
        ],
        { session: session ?? undefined }
      );
    });
  },
};
