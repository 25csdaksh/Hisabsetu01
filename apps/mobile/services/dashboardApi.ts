import type {
  CategoryBreakdownItemDTO,
  DashboardOverviewDTO,
  FinancialReportDTO,
  FinancialTransactionDTO,
} from '@hisabsetu/shared';
import type { DatePreset } from '@hisabsetu/validation';
import { mobileApiRequest } from './apiClient';

function toQs(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export const mobileDashboardApi = {
  getOverview() {
    return mobileApiRequest<DashboardOverviewDTO>('/dashboard/overview');
  },

  getCategoryBreakdown(preset: DatePreset = 'this_month') {
    return mobileApiRequest<{ items: CategoryBreakdownItemDTO[] }>(
      `/dashboard/category-breakdown?preset=${preset}`
    );
  },

  getRecentTransactions(limit = 8) {
    return mobileApiRequest<{ items: FinancialTransactionDTO[] }>(
      `/dashboard/recent-transactions?limit=${limit}`
    );
  },

  getReport(params: Record<string, string | number | undefined>) {
    return mobileApiRequest<FinancialReportDTO>(`/reports${toQs(params)}`);
  },
};
