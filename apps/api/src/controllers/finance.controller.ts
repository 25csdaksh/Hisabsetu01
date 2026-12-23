import type { Request, Response } from 'express';
import { categoryService, transactionService } from '../services/categoryAndTransaction.service.js';
import { expenseService } from '../services/expense.service.js';
import { walletService } from '../services/wallet.service.js';
import { walletTransferService } from '../services/walletTransfer.service.js';
import { UnauthorizedError } from '../utils/errors.js';

function getUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export const walletController = {
  async create(req: Request, res: Response) {
    const wallet = await walletService.createWallet(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Wallet created', data: { wallet } });
  },

  async list(req: Request, res: Response) {
    const includeArchived = req.query.includeArchived === 'true';
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const data = await walletService.listWallets(getUserId(req), { includeArchived, search });
    res.status(200).json({ success: true, data });
  },

  async getById(req: Request, res: Response) {
    const wallet = await walletService.getWallet(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, data: { wallet } });
  },

  async update(req: Request, res: Response) {
    const wallet = await walletService.updateWallet(getUserId(req), String(req.params.id), req.body);
    res.status(200).json({ success: true, message: 'Wallet updated', data: { wallet } });
  },

  async archive(req: Request, res: Response) {
    const wallet = await walletService.archiveWallet(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, message: 'Wallet archived', data: { wallet } });
  },

  async restore(req: Request, res: Response) {
    const wallet = await walletService.restoreWallet(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, message: 'Wallet restored', data: { wallet } });
  },

  async setDefault(req: Request, res: Response) {
    const wallet = await walletService.setDefaultWallet(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, message: 'Default wallet updated', data: { wallet } });
  },

  async remove(req: Request, res: Response) {
    await walletService.deleteWallet(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, message: 'Wallet deleted', data: {} });
  },
};

export const expenseController = {
  async create(req: Request, res: Response) {
    const result = await expenseService.createExpense(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Expense created', data: result });
  },

  async list(req: Request, res: Response) {
    const query = (req as Request & { validatedQuery?: Parameters<typeof expenseService.listExpenses>[1] })
      .validatedQuery!;
    const result = await expenseService.listExpenses(getUserId(req), query);
    res.status(200).json({ success: true, data: result });
  },

  async getById(req: Request, res: Response) {
    const expense = await expenseService.getExpense(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, data: { expense } });
  },

  async update(req: Request, res: Response) {
    const result = await expenseService.updateExpense(
      getUserId(req),
      String(req.params.id),
      req.body
    );
    res.status(200).json({ success: true, message: 'Expense updated', data: result });
  },

  async remove(req: Request, res: Response) {
    await expenseService.deleteExpense(getUserId(req), String(req.params.id));
    res.status(200).json({ success: true, message: 'Expense deleted', data: {} });
  },
};

export const walletTransferController = {
  async create(req: Request, res: Response) {
    const result = await walletTransferService.createTransfer(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Transfer completed', data: result });
  },

  async list(req: Request, res: Response) {
    const page = typeof req.query.page === 'string' ? Number(req.query.page) : 1;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 20;
    const walletId = typeof req.query.walletId === 'string' ? req.query.walletId : undefined;
    const result = await walletTransferService.listTransfers(getUserId(req), {
      page,
      limit,
      walletId,
    });
    res.status(200).json({ success: true, data: result });
  },

  async getById(req: Request, res: Response) {
    const transfer = await walletTransferService.getTransfer(
      getUserId(req),
      String(req.params.id)
    );
    res.status(200).json({ success: true, data: { transfer } });
  },
};

export const categoryController = {
  async list(req: Request, res: Response) {
    const categories = await categoryService.listCategories(getUserId(req));
    res.status(200).json({ success: true, data: { categories } });
  },

  async create(req: Request, res: Response) {
    const category = await categoryService.createCategory(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Category created', data: { category } });
  },
};

export const transactionController = {
  async list(req: Request, res: Response) {
    const walletId = typeof req.query.walletId === 'string' ? req.query.walletId : undefined;
    const limit = typeof req.query.limit === 'string' ? Number(req.query.limit) : 30;
    const items = await transactionService.listTransactions(getUserId(req), { walletId, limit });
    res.status(200).json({ success: true, data: { items } });
  },
};
