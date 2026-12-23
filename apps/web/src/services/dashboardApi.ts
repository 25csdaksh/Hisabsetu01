import type {
  CategoryBreakdownItemDTO,
  DashboardOverviewDTO,
  ExpenseTrendPointDTO,
  FinancialReportDTO,
  FinancialTransactionDTO,
  PaymentBreakdownItemDTO,
  WalletAnalyticsItemDTO,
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

  getReport(params: Record<string, string | number | undefined>) {
    return apiRequest<FinancialReportDTO>(`/reports${toQs(params)}`);
  },
};
