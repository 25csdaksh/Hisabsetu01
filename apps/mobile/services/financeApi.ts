import type {
  ExpenseDTO,
  FinancialTransactionDTO,
  PaginatedResponse,
  WalletDTO,
  WalletTransferDTO,
} from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

export const mobileFinanceApi = {
  listWallets(includeArchived = false) {
    return mobileApiRequest<{ wallets: WalletDTO[]; totalBalanceMinor: number }>(
      `/wallets${includeArchived ? '?includeArchived=true' : ''}`
    );
  },

  createWallet(payload: {
    name: string;
    type: WalletDTO['type'];
    openingBalanceMinor: number;
    currency?: WalletDTO['currency'];
    description?: string;
  }) {
    return mobileApiRequest<{ wallet: WalletDTO }>('/wallets', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateWallet(id: string, payload: { name?: string; type?: WalletDTO['type']; description?: string | null }) {
    return mobileApiRequest<{ wallet: WalletDTO }>(`/wallets/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  setDefaultWallet(id: string) {
    return mobileApiRequest<{ wallet: WalletDTO }>(`/wallets/${id}/default`, { method: 'PATCH' });
  },

  archiveWallet(id: string) {
    return mobileApiRequest<{ wallet: WalletDTO }>(`/wallets/${id}/archive`, { method: 'PATCH' });
  },

  listExpenses(params: Record<string, string | number | undefined> = {}, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '') qs.set(k, String(v));
    });
    return mobileApiRequest<PaginatedResponse<ExpenseDTO>>(`/expenses?${qs.toString()}`, {
      signal,
    });
  },

  createExpense(payload: {
    walletId: string;
    title: string;
    amountMinor: number;
    category: string;
    transactionDate: string;
    paymentMethod: ExpenseDTO['paymentMethod'];
    description?: string;
  }) {
    return mobileApiRequest<{ expense: ExpenseDTO; wallet: WalletDTO | null }>('/expenses', {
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
      transactionDate: string;
      paymentMethod: ExpenseDTO['paymentMethod'];
      description: string;
    }>
  ) {
    return mobileApiRequest<{ expense: ExpenseDTO; wallet: WalletDTO | null }>(`/expenses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  deleteExpense(id: string) {
    return mobileApiRequest<Record<string, never>>(`/expenses/${id}`, { method: 'DELETE' });
  },

  createTransfer(payload: {
    fromWalletId: string;
    toWalletId: string;
    amountMinor: number;
    notes?: string;
  }) {
    return mobileApiRequest<{ transfer: WalletTransferDTO }>('/wallet-transfers', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listTransactions(limit = 15) {
    return mobileApiRequest<{ items: FinancialTransactionDTO[] }>(`/transactions?limit=${limit}`);
  },
};
