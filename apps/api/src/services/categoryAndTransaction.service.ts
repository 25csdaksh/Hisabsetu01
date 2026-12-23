import { DEFAULT_EXPENSE_CATEGORIES } from '@hisabsetu/constants';
import type { ExpenseCategoryDTO, FinancialTransactionDTO } from '@hisabsetu/shared';
import {
  ExpenseCategoryModel,
  ExpenseModel,
  WalletModel,
  WalletTransferModel,
} from '../models/index.js';
import { ConflictError } from '../utils/errors.js';

export const categoryService = {
  async listCategories(userId: string): Promise<ExpenseCategoryDTO[]> {
    const custom = await ExpenseCategoryModel.find({ userId, isActive: true }).sort({ name: 1 });
    const defaults: ExpenseCategoryDTO[] = DEFAULT_EXPENSE_CATEGORIES.map((c) => ({
      id: `default_${c.key}`,
      key: c.key,
      name: c.name,
      icon: c.icon,
      color: c.color,
      isDefault: true,
      isActive: true,
    }));

    const customDtos: ExpenseCategoryDTO[] = custom.map((c) => ({
      id: c._id.toString(),
      userId: c.userId?.toString(),
      key: c.key,
      name: c.name,
      icon: c.icon,
      color: c.color,
      isDefault: false,
      isActive: c.isActive,
    }));

    return [...defaults, ...customDtos];
  },

  async createCategory(
    userId: string,
    input: { name: string; icon: string; color: string }
  ): Promise<ExpenseCategoryDTO> {
    const key = input.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    const isDefaultDup = DEFAULT_EXPENSE_CATEGORIES.some(
      (c) => c.key === key || c.name.toLowerCase() === input.name.trim().toLowerCase()
    );
    if (isDefaultDup) {
      throw new ConflictError('A default category with this name already exists');
    }

    const existing = await ExpenseCategoryModel.findOne({ userId, key }).lean();
    if (existing) {
      throw new ConflictError('A custom category with this name already exists');
    }

    const created = await ExpenseCategoryModel.create({
      userId,
      key,
      name: input.name.trim(),
      icon: input.icon,
      color: input.color,
      isDefault: false,
      isActive: true,
    });

    return {
      id: created._id.toString(),
      userId: created.userId?.toString(),
      key: created.key,
      name: created.name,
      icon: created.icon,
      color: created.color,
      isDefault: false,
      isActive: created.isActive,
    };
  },
};

export const transactionService = {
  async listTransactions(
    userId: string,
    options: { walletId?: string; limit?: number } = {}
  ): Promise<FinancialTransactionDTO[]> {
    const limit = Math.min(100, Math.max(1, Number(options.limit ?? 30)));
    const expenseFilter: Record<string, unknown> = { userId, isDeleted: false };
    const transferFilter: Record<string, unknown> = { userId };

    if (options.walletId) {
      expenseFilter.walletId = options.walletId;
      transferFilter.$or = [{ fromWalletId: options.walletId }, { toWalletId: options.walletId }];
    }

    const [expenses, transfers, wallets] = await Promise.all([
      ExpenseModel.find(expenseFilter).sort({ transactionDate: -1 }).limit(limit),
      WalletTransferModel.find(transferFilter).sort({ transferDate: -1 }).limit(limit),
      WalletModel.find({ userId }).select('_id name').lean(),
    ]);

    const walletMap = new Map(wallets.map((w) => [w._id.toString(), w.name]));

    const expenseItems: FinancialTransactionDTO[] = expenses.map((e) => ({
      id: e._id.toString(),
      type: 'expense',
      title: e.title,
      amountMinor: e.amountMinor,
      currency: e.currency,
      transactionDate: e.transactionDate.toISOString(),
      walletId: e.walletId.toString(),
      walletName: walletMap.get(e.walletId.toString()),
      category: e.category,
      paymentMethod: e.paymentMethod,
      notes: e.notes ?? e.description,
      createdAt: e.createdAt.toISOString(),
    }));

    const transferItems: FinancialTransactionDTO[] = transfers.map((t) => ({
      id: t._id.toString(),
      type: 'wallet_transfer',
      title: `Transfer: ${walletMap.get(t.fromWalletId.toString()) ?? 'Wallet'} → ${
        walletMap.get(t.toWalletId.toString()) ?? 'Wallet'
      }`,
      amountMinor: t.amountMinor,
      currency: t.currency,
      transactionDate: t.transferDate.toISOString(),
      walletId: t.fromWalletId.toString(),
      walletName: walletMap.get(t.fromWalletId.toString()),
      toWalletId: t.toWalletId.toString(),
      toWalletName: walletMap.get(t.toWalletId.toString()),
      notes: t.notes,
      createdAt: t.createdAt.toISOString(),
    }));

    return [...expenseItems, ...transferItems]
      .sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime())
      .slice(0, limit);
  },
};
