import mongoose from 'mongoose';
import type { CurrencyCode, PaymentMethod } from '@hisabsetu/constants';
import type { FinancialReportDTO } from '@hisabsetu/shared';
import type { DatePreset } from '@hisabsetu/validation';
import { ExpenseModel, UserProfileModel, WalletModel } from '../models/index.js';
import { BadRequestError } from '../utils/errors.js';
import { getPeriodBounds, validateTimeZone } from '../utils/timezone.js';
import { buildPeriodComparison } from './dashboard.service.js';
import { toExpenseDTO } from './expense.service.js';

export const reportService = {
  async generateReport(
    userId: string,
    query: {
      reportType: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
      preset?: DatePreset;
      startDate?: string;
      endDate?: string;
      category?: string;
      walletId?: string;
      paymentMethod?: PaymentMethod;
      minAmountMinor?: number;
      maxAmountMinor?: number;
      search?: string;
      page: number;
      limit: number;
    },
    now: Date = new Date()
  ): Promise<FinancialReportDTO> {
    const profile = await UserProfileModel.findOne({ userId }).select('timezone').lean();
    const timezone = validateTimeZone(profile?.timezone);

    const effectivePreset: DatePreset =
      query.preset ??
      (query.reportType === 'daily'
        ? 'today'
        : query.reportType === 'weekly'
          ? 'this_week'
          : query.reportType === 'monthly'
            ? 'this_month'
            : query.reportType === 'yearly'
              ? 'this_year'
              : 'custom');

    const bounds = getPeriodBounds(
      effectivePreset,
      timezone,
      now,
      query.startDate,
      query.endDate
    );

    const match: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      isDeleted: false,
      transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
    };

    if (query.category) match.category = query.category;
    if (query.paymentMethod) match.paymentMethod = query.paymentMethod;
    if (query.walletId) {
      if (!mongoose.isValidObjectId(query.walletId)) {
        throw new BadRequestError('Invalid walletId');
      }
      match.walletId = new mongoose.Types.ObjectId(query.walletId);
    }
    if (query.minAmountMinor !== undefined || query.maxAmountMinor !== undefined) {
      const amtFilter: Record<string, number> = {};
      if (query.minAmountMinor !== undefined) amtFilter.$gte = query.minAmountMinor;
      if (query.maxAmountMinor !== undefined) amtFilter.$lte = query.maxAmountMinor;
      match.amountMinor = amtFilter;
    }
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = { $regex: escaped, $options: 'i' };
      match.$or = [{ title: regex }, { description: regex }, { category: regex }, { tags: regex }];
    }

    const trendFormat = query.reportType === 'yearly' ? '%Y-%m' : '%Y-%m-%d';
    const skip = (query.page - 1) * query.limit;

    // Previous period comparison for monthly/yearly
    const prevPreset: DatePreset =
      effectivePreset === 'this_month'
        ? 'last_month'
        : effectivePreset === 'this_year'
          ? 'last_year'
          : effectivePreset === 'this_week'
            ? 'last_week'
            : 'yesterday';
    const prevBounds = getPeriodBounds(prevPreset, timezone, now);

    const [aggResult, prevAgg, wallets, pagedExpenses, totalMatchingCount] = await Promise.all([
      ExpenseModel.aggregate([
        { $match: match },
        {
          $facet: {
            totals: [
              {
                $group: {
                  _id: '$currency',
                  amountMinor: { $sum: '$amountMinor' },
                  count: { $sum: 1 },
                },
              },
            ],
            trend: [
              {
                $group: {
                  _id: {
                    period: { $dateToString: { format: trendFormat, date: '$transactionDate', timezone } },
                    currency: '$currency',
                  },
                  totalMinor: { $sum: '$amountMinor' },
                  count: { $sum: 1 },
                },
              },
              { $sort: { '_id.period': 1 } },
            ],
            dailyTotals: [
              {
                $group: {
                  _id: {
                    date: { $dateToString: { format: '%Y-%m-%d', date: '$transactionDate', timezone } },
                    currency: '$currency',
                  },
                  totalMinor: { $sum: '$amountMinor' },
                },
              },
              { $sort: { totalMinor: -1 } },
              { $limit: 1 },
            ],
            categories: [
              {
                $group: {
                  _id: { category: '$category', currency: '$currency' },
                  totalMinor: { $sum: '$amountMinor' },
                  count: { $sum: 1 },
                },
              },
              { $sort: { totalMinor: -1 } },
            ],
            wallets: [
              {
                $group: {
                  _id: '$walletId',
                  totalExpensesMinor: { $sum: '$amountMinor' },
                  expenseCount: { $sum: 1 },
                  lastActivityDate: { $max: '$transactionDate' },
                },
              },
            ],
            payments: [
              {
                $group: {
                  _id: { paymentMethod: '$paymentMethod', currency: '$currency' },
                  totalMinor: { $sum: '$amountMinor' },
                  count: { $sum: 1 },
                },
              },
              { $sort: { totalMinor: -1 } },
            ],
            highest: [
              { $sort: { amountMinor: -1 } },
              { $limit: 1 },
              { $project: { title: 1, amountMinor: 1, currency: 1, category: 1, transactionDate: 1 } },
            ],
          },
        },
      ]),
      ExpenseModel.aggregate([
        {
          $match: {
            userId: new mongoose.Types.ObjectId(userId),
            isDeleted: false,
            transactionDate: { $gte: prevBounds.startDate, $lte: prevBounds.endDate },
          },
        },
        { $group: { _id: '$currency', amountMinor: { $sum: '$amountMinor' } } },
      ]),
      WalletModel.find({ userId }).lean(),
      ExpenseModel.find(match).sort({ transactionDate: -1, _id: -1 }).skip(skip).limit(query.limit),
      ExpenseModel.countDocuments(match),
    ]);

    const facet = aggResult[0] ?? {};
    const totalsByCurrency = (facet.totals ?? []).map(
      (t: { _id: CurrencyCode; amountMinor: number }) => ({
        currency: t._id,
        amountMinor: Number(t.amountMinor),
      })
    );

    const prevTotalsByCurrency = prevAgg.map((p: { _id: CurrencyCode; amountMinor: number }) => ({
      currency: p._id,
      amountMinor: Number(p.amountMinor),
    }));

    const daySpan = Math.max(
      1,
      Math.ceil((bounds.endDate.getTime() - bounds.startDate.getTime()) / (24 * 60 * 60 * 1000))
    );

    const averageDailyByCurrency = totalsByCurrency.map(
      (t: { currency: CurrencyCode; amountMinor: number }) => ({
        currency: t.currency,
        amountMinor: Math.round(t.amountMinor / daySpan),
      })
    );

    const currSumMap = new Map<CurrencyCode, number>(
      totalsByCurrency.map((t: { currency: CurrencyCode; amountMinor: number }) => [
        t.currency,
        t.amountMinor,
      ])
    );

    const categoryBreakdown = (facet.categories ?? []).map(
      (c: { _id: { category: string; currency: CurrencyCode }; totalMinor: number; count: number }) => {
        const denom = currSumMap.get(c._id.currency) ?? 1;
        return {
          category: c._id.category,
          currency: c._id.currency,
          totalMinor: Number(c.totalMinor),
          count: Number(c.count),
          percentage: Number(((Number(c.totalMinor) / denom) * 100).toFixed(1)),
          averageMinor: Math.round(Number(c.totalMinor) / Math.max(1, Number(c.count))),
        };
      }
    );

    const paymentBreakdown = (facet.payments ?? []).map(
      (p: {
        _id: { paymentMethod: PaymentMethod; currency: CurrencyCode };
        totalMinor: number;
        count: number;
      }) => {
        const denom = currSumMap.get(p._id.currency) ?? 1;
        return {
          paymentMethod: p._id.paymentMethod,
          currency: p._id.currency,
          totalMinor: Number(p.totalMinor),
          count: Number(p.count),
          percentage: Number(((Number(p.totalMinor) / denom) * 100).toFixed(1)),
        };
      }
    );

    const walletStatsMap = new Map<
      string,
      { totalExpensesMinor: number; expenseCount: number; lastActivityDate?: string }
    >(
      (facet.wallets ?? []).map(
        (w: {
          _id: unknown;
          totalExpensesMinor: number;
          expenseCount: number;
          lastActivityDate?: Date;
        }) => [
          String(w._id),
          {
            totalExpensesMinor: Number(w.totalExpensesMinor),
            expenseCount: Number(w.expenseCount),
            lastActivityDate: w.lastActivityDate
              ? new Date(w.lastActivityDate).toISOString()
              : undefined,
          },
        ]
      )
    );

    const walletNameMap = new Map(wallets.map((w) => [w._id.toString(), w.name]));
    const walletBreakdown = wallets.map((w) => {
      const st = walletStatsMap.get(w._id.toString());
      return {
        id: w._id.toString(),
        name: w.name,
        type: w.type,
        currency: w.currency as CurrencyCode,
        openingBalanceMinor: w.openingBalanceMinor,
        currentBalanceMinor: w.currentBalanceMinor,
        totalExpensesMinor: st?.totalExpensesMinor ?? 0,
        expenseCount: st?.expenseCount ?? 0,
        isDefault: w.isDefault,
        isArchived: w.isArchived,
        lastActivityDate: st?.lastActivityDate,
      };
    });

    const highestDoc = facet.highest?.[0];
    const highestDayDoc = facet.dailyTotals?.[0];

    return {
      reportType: query.reportType,
      timezone,
      startDate: bounds.startDate.toISOString(),
      endDate: bounds.endDate.toISOString(),
      totalsByCurrency,
      transactionCount: totalMatchingCount,
      averageDailyByCurrency,
      highestExpense: highestDoc
        ? {
            id: String(highestDoc._id),
            title: String(highestDoc.title),
            amountMinor: Number(highestDoc.amountMinor),
            currency: highestDoc.currency as CurrencyCode,
            category: String(highestDoc.category),
            transactionDate: new Date(highestDoc.transactionDate).toISOString(),
          }
        : null,
      highestSpendingDay: highestDayDoc
        ? {
            date: String(highestDayDoc._id.date),
            totalMinor: Number(highestDayDoc.totalMinor),
            currency: highestDayDoc._id.currency as CurrencyCode,
          }
        : null,
      trend: (facet.trend ?? []).map(
        (t: { _id: { period: string; currency: CurrencyCode }; totalMinor: number; count: number }) => ({
          period: t._id.period,
          label: t._id.period,
          currency: t._id.currency,
          totalMinor: Number(t.totalMinor),
          count: Number(t.count),
        })
      ),
      categoryBreakdown,
      walletBreakdown,
      paymentBreakdown,
      comparison: buildPeriodComparison(totalsByCurrency, prevTotalsByCurrency),
      expenses: {
        items: pagedExpenses.map((e) => toExpenseDTO(e, walletNameMap.get(e.walletId.toString()))),
        pagination: {
          page: query.page,
          limit: query.limit,
          total: totalMatchingCount,
          totalPages: Math.max(1, Math.ceil(totalMatchingCount / query.limit)),
        },
      },
    };
  },
};
