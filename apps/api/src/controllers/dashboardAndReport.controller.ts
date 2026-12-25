import type { Request, Response } from 'express';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import { dashboardService } from '../services/dashboard.service.js';
import { reportService } from '../services/report.service.js';
import { UnauthorizedError } from '../utils/errors.js';

function getUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

type DashboardQuery = {
  preset: DatePreset;
  granularity: TrendGranularity;
  startDate?: string;
  endDate?: string;
  limit: number;
};

export const dashboardController = {
  async overview(req: Request, res: Response) {
    const data = await dashboardService.getOverview(getUserId(req));
    res.status(200).json({ success: true, data });
  },

  async expenseTrend(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const points = await dashboardService.getExpenseTrend(getUserId(req), q);
    res.status(200).json({ success: true, data: { points } });
  },

  async categoryBreakdown(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const items = await dashboardService.getCategoryBreakdown(getUserId(req), q);
    res.status(200).json({ success: true, data: { items } });
  },

  async walletOverview(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const wallets = await dashboardService.getWalletOverview(getUserId(req), q);
    res.status(200).json({ success: true, data: { wallets } });
  },

  async walletAnalytics(req: Request, res: Response) {
    const q = (
      req as Request & {
        validatedQuery?: DashboardQuery & { walletIds?: string; currency?: string };
      }
    ).validatedQuery!;
    const analytics = await dashboardService.getWalletAnalytics(getUserId(req), q);
    res.status(200).json({ success: true, data: analytics });
  },

  async paymentBreakdown(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const items = await dashboardService.getPaymentBreakdown(getUserId(req), q);
    res.status(200).json({ success: true, data: { items } });
  },

  async recentTransactions(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const items = await dashboardService.getRecentTransactions(getUserId(req), q.limit);
    res.status(200).json({ success: true, data: { items } });
  },

  async topCategories(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: DashboardQuery }).validatedQuery!;
    const items = await dashboardService.getTopCategories(getUserId(req), q);
    res.status(200).json({ success: true, data: { items } });
  },

  async groupActivity(req: Request, res: Response) {
    const items = await dashboardService.getGroupActivityForUser(getUserId(req), 50);
    res.status(200).json({ success: true, data: { items } });
  },

  async groupAnalytics(req: Request, res: Response) {
    const data = await dashboardService.getGroupAnalytics(getUserId(req), {
      groupId: typeof req.query.groupId === 'string' ? req.query.groupId : undefined,
      preset: typeof req.query.preset === 'string' ? (req.query.preset as DatePreset) : 'this_month',
      startDate: typeof req.query.startDate === 'string' ? req.query.startDate : undefined,
      endDate: typeof req.query.endDate === 'string' ? req.query.endDate : undefined,
      currency: typeof req.query.currency === 'string' ? req.query.currency : undefined,
    });
    res.status(200).json({ success: true, data });
  },
};

export const reportController = {
  async generate(req: Request, res: Response) {
    const q = (req as Request & { validatedQuery?: Parameters<typeof reportService.generateReport>[1] })
      .validatedQuery!;
    const report = await reportService.generateReport(getUserId(req), q);
    res.status(200).json({ success: true, data: report });
  },
};
