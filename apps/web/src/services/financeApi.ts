import type {
  ExpenseCategoryDTO,
  ExpenseDTO,
  FinancialTransactionDTO,
  PaginatedResponse,
  WalletDTO,
  WalletTransferDTO,
} from '@hisabsetu/shared';
import { apiRequest } from './apiClient';

export const financeApi = {
  // Wallets
  listWallets(params?: { includeArchived?: boolean; search?: string }) {
    const qs = new URLSearchParams();
    if (params?.includeArchived) qs.set('includeArchived', 'true');
    if (params?.search) qs.set('search', params.search);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ wallets: WalletDTO[]; totalBalanceMinor: number }>(`/wallets${suffix}`);
  },

  createWallet(payload: {
    name: string;
    type: WalletDTO['type'];
    openingBalanceMinor: number;
    currency?: WalletDTO['currency'];
    description?: string;
    isDefault?: boolean;
  }) {
    return apiRequest<{ wallet: WalletDTO }>('/wallets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateWallet(
    id: string,
    payload: {
      name?: string;
      type?: WalletDTO['type'];
      description?: string | null;
      isDefault?: boolean;
    }
  ) {
    return apiRequest<{ wallet: WalletDTO }>(`/wallets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  archiveWallet(id: string) {
    return apiRequest<{ wallet: WalletDTO }>(`/wallets/${id}/archive`, { method: 'PATCH' });
  },

  restoreWallet(id: string) {
    return apiRequest<{ wallet: WalletDTO }>(`/wallets/${id}/restore`, { method: 'PATCH' });
  },

  setDefaultWallet(id: string) {
    return apiRequest<{ wallet: WalletDTO }>(`/wallets/${id}/default`, { method: 'PATCH' });
  },

  deleteWallet(id: string) {
    return apiRequest<Record<string, never>>(`/wallets/${id}`, { method: 'DELETE' });
  },

  // Expenses
  listExpenses(params: Record<string, string | number | undefined>, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return apiRequest<PaginatedResponse<ExpenseDTO>>(`/expenses?${qs.toString()}`, { signal });
  },

  createExpense(payload: {
    walletId: string;
    title: string;
    amountMinor: number;
    category: string;
    subcategory?: string;
    transactionDate: string;
    transactionTime?: string;
    paymentMethod: ExpenseDTO['paymentMethod'];
    description?: string;
    notes?: string;
    tags?: string[];
    location?: string;
    idempotencyKey?: string;
  }) {
    return apiRequest<{ expense: ExpenseDTO; wallet: WalletDTO | null }>('/expenses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateExpense(
    id: string,
    payload: Partial<{
      walletId: string;
      title: string;
      amountMinor: number;
      category: string;
      subcategory: string;
      transactionDate: string;
      transactionTime: string;
      paymentMethod: ExpenseDTO['paymentMethod'];
      description: string;
      notes: string;
      tags: string[];
      location: string;
    }>
  ) {
    return apiRequest<{ expense: ExpenseDTO; wallet: WalletDTO | null }>(`/expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteExpense(id: string) {
    return apiRequest<Record<string, never>>(`/expenses/${id}`, { method: 'DELETE' });
  },

  // Wallet Transfers
  listTransfers(params?: { walletId?: string; page?: number; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.walletId) qs.set('walletId', params.walletId);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<PaginatedResponse<WalletTransferDTO>>(`/wallet-transfers${suffix}`);
  },

  createTransfer(payload: {
    fromWalletId: string;
    toWalletId: string;
    amountMinor: number;
    notes?: string;
    transferDate?: string;
    idempotencyKey?: string;
  }) {
    return apiRequest<{
      transfer: WalletTransferDTO;
      fromWallet: WalletDTO | null;
      toWallet: WalletDTO | null;
    }>('/wallet-transfers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Categories & Transactions
  listCategories() {
    return apiRequest<{ categories: ExpenseCategoryDTO[] }>('/categories');
  },

  listTransactions(params?: { walletId?: string; limit?: number }) {
    const qs = new URLSearchParams();
    if (params?.walletId) qs.set('walletId', params.walletId);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<{ items: FinancialTransactionDTO[] }>(`/transactions${suffix}`);
  },
};
