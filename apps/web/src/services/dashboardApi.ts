import type {
  CategoryBreakdownItemDTO,
  DashboardOverviewDTO,
  ExpenseTrendPointDTO,
  FinancialReportDTO,
  FinancialTransactionDTO,
  PaymentBreakdownItemDTO,
  WalletAnalyticsItemDTO,
  WalletDetailedAnalyticsDTO,
} from '@hisabsetu/shared';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import { apiRequest } from './apiClient';

function toQs(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const dashboardApi = {
  getOverview() {
    return apiRequest<DashboardOverviewDTO>('/dashboard/overview');
  },

  getExpenseTrend(params: {
    preset: DatePreset;
    granularity: TrendGranularity;
    startDate?: string;
    endDate?: string;
  }) {
    return apiRequest<{ points: ExpenseTrendPointDTO[] }>(
      `/dashboard/expense-trend${toQs(params)}`
    );
  },

  getCategoryBreakdown(params: { preset: DatePreset; startDate?: string; endDate?: string }) {
    return apiRequest<{ items: CategoryBreakdownItemDTO[] }>(
      `/dashboard/category-breakdown${toQs(params)}`
    );
  },

  getWalletOverview(params: { preset: DatePreset; startDate?: string; endDate?: string }) {
    return apiRequest<{ wallets: WalletAnalyticsItemDTO[] }>(
      `/dashboard/wallet-overview${toQs(params)}`
    );
  },

  getWalletAnalytics(params: {
    walletIds?: string[];
    preset: DatePreset;
    granularity: TrendGranularity;
    startDate?: string;
    endDate?: string;
    currency?: string;
  }) {
    const query: Record<string, string | number | undefined> = {
      walletIds: params.walletIds && params.walletIds.length > 0 ? params.walletIds.join(',') : undefined,
      preset: params.preset,
      granularity: params.granularity,
      startDate: params.startDate,
      endDate: params.endDate,
      currency: params.currency,
    };
    return apiRequest<WalletDetailedAnalyticsDTO>(`/dashboard/wallet-analytics${toQs(query)}`);
  },

  getPaymentBreakdown(params: { preset: DatePreset; startDate?: string; endDate?: string }) {
    return apiRequest<{ items: PaymentBreakdownItemDTO[] }>(
      `/dashboard/payment-breakdown${toQs(params)}`
    );
  },

  getRecentTransactions(limit = 8) {
    return apiRequest<{ items: FinancialTransactionDTO[] }>(
      `/dashboard/recent-transactions?limit=${limit}`
    );
  },

  getGroupActivity() {
    return apiRequest<{
      items: Array<{
        id: string;
        kind: 'group_expense_share' | 'group_settlement';
        groupId: string;
        groupName: string;
        title: string;
        category: string;
        amountMinor: number;
        totalGroupAmountMinor?: number;
        currency: 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED';
        paymentMethod?: 'manual' | 'upi';
        date: string;
        notes?: string;
      }>;
    }>('/dashboard/group-activity');
  },

  getGroupAnalytics(params: {
    groupId?: string;
    preset?: DatePreset;
    startDate?: string;
    endDate?: string;
    currency?: string;
  }) {
    return apiRequest<{
      availableCurrencies: Array<'INR' | 'USD' | 'EUR' | 'GBP' | 'AED'>;
      activeCurrency: 'INR' | 'USD' | 'EUR' | 'GBP' | 'AED' | null;
      requiresCurrencySelection: boolean;
      totalGroupExpensesMinor: number;
      myTotalShareMinor: number;
      expenseCount: number;
      categoryBreakdown: Array<{
        category: string;
        color: string;
        totalMinor: number;
        count: number;
        percentage: number;
      }>;
      memberBreakdown: Array<{
        userId: string;
        fullName: string;
        totalShareMinor: number;
        totalPaidMinor: number;
      }>;
    }>(`/dashboard/group-analytics${toQs(params)}`);
  },

  getReport(params: Record<string, string | number | undefined>) {
    return apiRequest<FinancialReportDTO>(`/reports${toQs(params)}`);
  },
};
