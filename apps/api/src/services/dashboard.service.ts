import mongoose from 'mongoose';
import { formatCurrency } from '@hisabsetu/calculations';
import type { CurrencyCode, PaymentMethod } from '@hisabsetu/constants';
import type {
  CategoryBreakdownItemDTO,
  CurrencyAmountDTO,
  DashboardOverviewDTO,
  ExpenseTrendPointDTO,
  PaymentBreakdownItemDTO,
  PeriodComparisonDTO,
  WalletAnalyticsItemDTO,
} from '@hisabsetu/shared';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import { ExpenseModel, UserProfileModel, WalletModel } from '../models/index.js';
import { getPeriodBounds, validateTimeZone } from '../utils/timezone.js';
import { transactionService } from './categoryAndTransaction.service.js';

async function getUserContext(userId: string): Promise<{
  userObjectId: mongoose.Types.ObjectId;
  timezone: string;
  preferredCurrency: CurrencyCode;
}> {
  const profile = await UserProfileModel.findOne({ userId })
    .select('timezone preferredCurrency')
    .lean();
  return {
    userObjectId: new mongoose.Types.ObjectId(userId),
    timezone: validateTimeZone(profile?.timezone),
    preferredCurrency: (profile?.preferredCurrency as CurrencyCode) ?? 'INR',
  };
}

function mapCurrencyTotals(
  rows: Array<{ _id: CurrencyCode; totalMinor: number }>
): CurrencyAmountDTO[] {
  return rows.map((r) => ({ currency: r._id, amountMinor: r.totalMinor }));
}

export function buildPeriodComparison(
  currentRows: CurrencyAmountDTO[],
  previousRows: CurrencyAmountDTO[]
): PeriodComparisonDTO[] {
  const currencies = new Set<CurrencyCode>([
    ...currentRows.map((r) => r.currency),
    ...previousRows.map((r) => r.currency),
  ]);

  const currentMap = new Map(currentRows.map((r) => [r.currency, r.amountMinor]));
  const prevMap = new Map(previousRows.map((r) => [r.currency, r.amountMinor]));

  return Array.from(currencies).map((currency) => {
    const currentMonthMinor = currentMap.get(currency) ?? 0;
    const previousMonthMinor = prevMap.get(currency) ?? 0;
    const differenceMinor = currentMonthMinor - previousMonthMinor;

    if (previousMonthMinor === 0) {
      return {
        currency,
        currentMonthMinor,
        previousMonthMinor,
        differenceMinor,
        percentageChange: null,
        trend: 'no_previous_data',
        label: currentMonthMinor > 0 ? 'No previous spending' : 'No spending in either period',
      };
    }

    const pct = Number(((differenceMinor / previousMonthMinor) * 100).toFixed(1));
    const trend = differenceMinor > 0 ? 'up' : differenceMinor < 0 ? 'down' : 'flat';
    const label =
      trend === 'up'
        ? `Up ${Math.abs(pct)}% vs previous period`
        : trend === 'down'
          ? `Down ${Math.abs(pct)}% vs previous period`
          : 'Unchanged vs previous period';

    return {
      currency,
      currentMonthMinor,
      previousMonthMinor,
      differenceMinor,
      percentageChange: pct,
      trend,
      label,
    };
  });
}

export const dashboardService = {
  async getOverview(userId: string, now: Date = new Date()): Promise<DashboardOverviewDTO> {
    const { userObjectId, timezone, preferredCurrency } = await getUserContext(userId);

    const todayBounds = getPeriodBounds('today', timezone, now);
    const weekBounds = getPeriodBounds('this_week', timezone, now);
    const monthBounds = getPeriodBounds('this_month', timezone, now);
    const lastMonthBounds = getPeriodBounds('last_month', timezone, now);
    const yearBounds = getPeriodBounds('this_year', timezone, now);

    const daysElapsedInMonth = Math.max(
      1,
      Math.ceil((now.getTime() - monthBounds.startDate.getTime()) / (24 * 60 * 60 * 1000))
    );

    const [wallets, expenseAgg] = await Promise.all([
      WalletModel.find({ userId, isArchived: false, isActive: true })
        .select('_id currency currentBalanceMinor isDefault')
        .lean(),
      ExpenseModel.aggregate([
        { $match: { userId: userObjectId, isDeleted: false } },
        {
          $facet: {
            today: [
              { $match: { transactionDate: { $gte: todayBounds.startDate, $lte: todayBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$amountMinor' } } },
            ],
            week: [
              { $match: { transactionDate: { $gte: weekBounds.startDate, $lte: weekBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$amountMinor' } } },
            ],
            month: [
              { $match: { transactionDate: { $gte: monthBounds.startDate, $lte: monthBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$amountMinor' }, count: { $sum: 1 } } },
            ],
            lastMonth: [
              {
                $match: {
                  transactionDate: {
                    $gte: lastMonthBounds.startDate,
                    $lte: lastMonthBounds.endDate,
                  },
                },
              },
              { $group: { _id: '$currency', totalMinor: { $sum: '$amountMinor' } } },
            ],
            year: [
              { $match: { transactionDate: { $gte: yearBounds.startDate, $lte: yearBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$amountMinor' } } },
            ],
            totalCount: [{ $count: 'count' }],
            highestExpense: [
              { $match: { transactionDate: { $gte: monthBounds.startDate, $lte: monthBounds.endDate } } },
              { $sort: { amountMinor: -1 } },
              { $limit: 1 },
              { $project: { title: 1, amountMinor: 1, currency: 1, category: 1, transactionDate: 1 } },
            ],
            topCategory: [
              { $match: { transactionDate: { $gte: monthBounds.startDate, $lte: monthBounds.endDate } } },
              {
                $group: {
                  _id: { category: '$category', currency: '$currency' },
                  count: { $sum: 1 },
                  totalMinor: { $sum: '$amountMinor' },
                },
              },
              { $sort: { totalMinor: -1 } },
              { $limit: 1 },
            ],
          },
        },
      ]),
    ]);

    const walletMap = new Map<CurrencyCode, number>();
    let defaultWalletId: string | undefined;
    for (const w of wallets) {
      const curr = w.currency as CurrencyCode;
      walletMap.set(curr, (walletMap.get(curr) ?? 0) + w.currentBalanceMinor);
      if (w.isDefault) defaultWalletId = w._id.toString();
    }

    const facet = expenseAgg[0] ?? {};
    const monthExpensesByCurrency = mapCurrencyTotals(facet.month ?? []);
    const lastMonthByCurrency = mapCurrencyTotals(facet.lastMonth ?? []);
    const periodComparison = buildPeriodComparison(monthExpensesByCurrency, lastMonthByCurrency);

    const averageDailyExpenseByCurrency = monthExpensesByCurrency.map((item) => ({
      currency: item.currency,
      amountMinor: Math.round(item.amountMinor / daysElapsedInMonth),
    }));

    const highestDoc = facet.highestExpense?.[0];
    const highestSingleExpense = highestDoc
      ? {
          id: String(highestDoc._id),
          title: String(highestDoc.title),
          amountMinor: Number(highestDoc.amountMinor),
          currency: highestDoc.currency as CurrencyCode,
          category: String(highestDoc.category),
          transactionDate: new Date(highestDoc.transactionDate).toISOString(),
        }
      : null;

    const topCatDoc = facet.topCategory?.[0];
    const mostUsedCategory = topCatDoc
      ? {
          category: String(topCatDoc._id.category),
          count: Number(topCatDoc.count),
          totalMinor: Number(topCatDoc.totalMinor),
          currency: topCatDoc._id.currency as CurrencyCode,
        }
      : null;

    const insights: string[] = [];
    if (mostUsedCategory) {
      insights.push(
        `Highest spending category this month: ${mostUsedCategory.category} (${formatCurrency(
          mostUsedCategory.totalMinor,
          mostUsedCategory.currency
        )} across ${mostUsedCategory.count} transactions).`
      );
    }
    if (highestSingleExpense) {
      insights.push(
        `Largest single expense this month: "${highestSingleExpense.title}" at ${formatCurrency(
          highestSingleExpense.amountMinor,
          highestSingleExpense.currency
        )}.`
      );
    }
    for (const comp of periodComparison) {
      insights.push(`${comp.currency}: ${comp.label}.`);
    }

    return {
      timezone,
      preferredCurrency,
      activeWalletsCount: wallets.length,
      defaultWalletId,
      walletBalancesByCurrency: Array.from(walletMap.entries()).map(([currency, amountMinor]) => ({
        currency,
        amountMinor,
      })),
      todayExpensesByCurrency: mapCurrencyTotals(facet.today ?? []),
      weekExpensesByCurrency: mapCurrencyTotals(facet.week ?? []),
      monthExpensesByCurrency,
      yearExpensesByCurrency: mapCurrencyTotals(facet.year ?? []),
      totalTransactionsCount: Number(facet.totalCount?.[0]?.count ?? 0),
      averageDailyExpenseByCurrency,
      highestSingleExpense,
      mostUsedCategory,
      periodComparison,
      insights,
    };
  },

  async getExpenseTrend(
    userId: string,
    query: {
      preset: DatePreset;
      granularity: TrendGranularity;
      startDate?: string;
      endDate?: string;
    },
    now: Date = new Date()
  ): Promise<ExpenseTrendPointDTO[]> {
    const { userObjectId, timezone } = await getUserContext(userId);
    const bounds = getPeriodBounds(query.preset, timezone, now, query.startDate, query.endDate);

    const format =
      query.granularity === 'daily'
        ? '%Y-%m-%d'
        : query.granularity === 'weekly'
          ? '%G-W%V'
          : query.granularity === 'monthly'
            ? '%Y-%m'
            : '%Y';

    const rows = await ExpenseModel.aggregate([
      {
        $match: {
          userId: userObjectId,
          isDeleted: false,
          transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
        },
      },
      {
        $group: {
          _id: {
            period: { $dateToString: { format, date: '$transactionDate', timezone } },
            currency: '$currency',
          },
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
      { $sort: { '_id.period': 1 } },
    ]);

    return rows.map((r) => ({
      period: String(r._id.period),
      label: String(r._id.period),
      currency: r._id.currency as CurrencyCode,
      totalMinor: Number(r.totalMinor),
      count: Number(r.count),
    }));
  },

  async getCategoryBreakdown(
    userId: string,
    query: { preset: DatePreset; startDate?: string; endDate?: string },
    now: Date = new Date()
  ): Promise<CategoryBreakdownItemDTO[]> {
    const { userObjectId, timezone } = await getUserContext(userId);
    const bounds = getPeriodBounds(query.preset, timezone, now, query.startDate, query.endDate);

    const rows = await ExpenseModel.aggregate([
      {
        $match: {
          userId: userObjectId,
          isDeleted: false,
          transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
        },
      },
      {
        $group: {
          _id: { category: '$category', currency: '$currency' },
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalMinor: -1 } },
    ]);

    const currencyTotals = new Map<CurrencyCode, number>();
    for (const r of rows) {
      const curr = r._id.currency as CurrencyCode;
      currencyTotals.set(curr, (currencyTotals.get(curr) ?? 0) + Number(r.totalMinor));
    }

    return rows.map((r) => {
      const curr = r._id.currency as CurrencyCode;
      const denom = currencyTotals.get(curr) ?? 1;
      const totalMinor = Number(r.totalMinor);
      const count = Number(r.count);
      return {
        category: String(r._id.category),
        currency: curr,
        totalMinor,
        count,
        percentage: Number(((totalMinor / denom) * 100).toFixed(1)),
        averageMinor: Math.round(totalMinor / Math.max(1, count)),
      };
    });
  },

  async getWalletOverview(
    userId: string,
    query: { preset: DatePreset; startDate?: string; endDate?: string },
    now: Date = new Date()
  ): Promise<WalletAnalyticsItemDTO[]> {
    const { userObjectId, timezone } = await getUserContext(userId);
    const bounds = getPeriodBounds(query.preset, timezone, now, query.startDate, query.endDate);

    const [wallets, expenseByWallet] = await Promise.all([
      WalletModel.find({ userId }).sort({ isArchived: 1, isDefault: -1, createdAt: 1 }).lean(),
      ExpenseModel.aggregate([
        {
          $match: {
            userId: userObjectId,
            isDeleted: false,
            transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
          },
        },
        {
          $group: {
            _id: '$walletId',
            totalExpensesMinor: { $sum: '$amountMinor' },
            expenseCount: { $sum: 1 },
            lastActivityDate: { $max: '$transactionDate' },
          },
        },
      ]),
    ]);

    const statsMap = new Map(
      expenseByWallet.map((row) => [
        String(row._id),
        {
          totalExpensesMinor: Number(row.totalExpensesMinor),
          expenseCount: Number(row.expenseCount),
          lastActivityDate: row.lastActivityDate
            ? new Date(row.lastActivityDate).toISOString()
            : undefined,
        },
      ])
    );

    return wallets.map((w) => {
      const st = statsMap.get(w._id.toString());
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
  },

  async getPaymentBreakdown(
    userId: string,
    query: { preset: DatePreset; startDate?: string; endDate?: string },
    now: Date = new Date()
  ): Promise<PaymentBreakdownItemDTO[]> {
    const { userObjectId, timezone } = await getUserContext(userId);
    const bounds = getPeriodBounds(query.preset, timezone, now, query.startDate, query.endDate);

    const rows = await ExpenseModel.aggregate([
      {
        $match: {
          userId: userObjectId,
          isDeleted: false,
          transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
        },
      },
      {
        $group: {
          _id: { paymentMethod: '$paymentMethod', currency: '$currency' },
          totalMinor: { $sum: '$amountMinor' },
          count: { $sum: 1 },
        },
      },
      { $sort: { totalMinor: -1 } },
    ]);

    const currencyTotals = new Map<CurrencyCode, number>();
    for (const r of rows) {
      const curr = r._id.currency as CurrencyCode;
      currencyTotals.set(curr, (currencyTotals.get(curr) ?? 0) + Number(r.totalMinor));
    }

    return rows.map((r) => {
      const curr = r._id.currency as CurrencyCode;
      const denom = currencyTotals.get(curr) ?? 1;
      const totalMinor = Number(r.totalMinor);
      return {
        paymentMethod: r._id.paymentMethod as PaymentMethod,
        currency: curr,
        totalMinor,
        count: Number(r.count),
        percentage: Number(((totalMinor / denom) * 100).toFixed(1)),
      };
    });
  },

  async getRecentTransactions(userId: string, limit = 10) {
    return transactionService.listTransactions(userId, { limit });
  },

  async getTopCategories(
    userId: string,
    query: { preset: DatePreset; startDate?: string; endDate?: string; limit?: number },
    now: Date = new Date()
  ) {
    const all = await this.getCategoryBreakdown(userId, query, now);
    return all.slice(0, query.limit ?? 5);
  },
};
