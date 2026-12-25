import mongoose from 'mongoose';
import { formatCurrency } from '@hisabsetu/calculations';
import { getCategoryColor, type CurrencyCode, type PaymentMethod } from '@hisabsetu/constants';
import type {
  CategoryBreakdownItemDTO,
  CombinedCategoryAnalyticsItemDTO,
  CurrencyAmountDTO,
  DashboardOverviewDTO,
  ExpenseTrendPointDTO,
  PaymentBreakdownItemDTO,
  PeriodComparisonDTO,
  WalletAnalyticsItemDTO,
  WalletDetailedAnalyticsDTO,
} from '@hisabsetu/shared';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import {
  ExpenseModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  GroupSettlementModel,
  UserModel,
  UserProfileModel,
  WalletModel,
} from '../models/index.js';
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

    const [wallets, expenseAgg, groupShareAgg] = await Promise.all([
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
      GroupExpenseModel.aggregate([
        {
          $match: {
            isDeleted: false,
            status: 'active',
            'splits.userId': userObjectId,
          },
        },
        { $unwind: '$splits' },
        { $match: { 'splits.userId': userObjectId, 'splits.shareMinor': { $gt: 0 } } },
        {
          $facet: {
            today: [
              { $match: { expenseDate: { $gte: todayBounds.startDate, $lte: todayBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$splits.shareMinor' } } },
            ],
            month: [
              { $match: { expenseDate: { $gte: monthBounds.startDate, $lte: monthBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$splits.shareMinor' } } },
            ],
            year: [
              { $match: { expenseDate: { $gte: yearBounds.startDate, $lte: yearBounds.endDate } } },
              { $group: { _id: '$currency', totalMinor: { $sum: '$splits.shareMinor' } } },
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

    const groupFacet = groupShareAgg[0] ?? {};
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
      todayGroupSharesByCurrency: mapCurrencyTotals(groupFacet.today ?? []),
      weekExpensesByCurrency: mapCurrencyTotals(facet.week ?? []),
      monthExpensesByCurrency,
      monthGroupSharesByCurrency: mapCurrencyTotals(groupFacet.month ?? []),
      yearExpensesByCurrency: mapCurrencyTotals(facet.year ?? []),
      yearGroupSharesByCurrency: mapCurrencyTotals(groupFacet.year ?? []),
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
        icon: w.icon,
        color: w.color,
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

  async getWalletAnalytics(
    userId: string,
    query: {
      walletIds?: string;
      preset: DatePreset;
      granularity: TrendGranularity;
      startDate?: string;
      endDate?: string;
      currency?: string;
    },
    now: Date = new Date()
  ): Promise<WalletDetailedAnalyticsDTO> {
    const { userObjectId, timezone } = await getUserContext(userId);
    const bounds = getPeriodBounds(query.preset, timezone, now, query.startDate, query.endDate);

    const requestedIds = (query.walletIds ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => mongoose.isValidObjectId(s));

    const walletFilter: Record<string, unknown> = { userId: userObjectId };
    if (requestedIds.length > 0) {
      walletFilter._id = { $in: requestedIds.map((id) => new mongoose.Types.ObjectId(id)) };
    } else {
      walletFilter.isArchived = false;
    }

    const wallets = await WalletModel.find(walletFilter)
      .select('_id name currency isArchived')
      .lean();

    if (wallets.length === 0) {
      return {
        selectedWalletIds: [],
        availableCurrencies: [],
        activeCurrency: null,
        requiresCurrencySelection: false,
        totalExpensesMinor: 0,
        transactionCount: 0,
        averageExpenseMinor: 0,
        categoryBreakdown: [],
        trendPoints: [],
        walletComparison: [],
      };
    }

    const walletMap = new Map(wallets.map((w) => [w._id.toString(), w]));
    const availableCurrencies = Array.from(
      new Set(wallets.map((w) => w.currency as CurrencyCode))
    ).sort();

    // Multi-currency safety: never combine amounts from different currencies
    const requestedCurr = query.currency as CurrencyCode | undefined;
    const activeCurrency: CurrencyCode | null =
      requestedCurr && availableCurrencies.includes(requestedCurr)
        ? requestedCurr
        : availableCurrencies.length === 1
          ? availableCurrencies[0]
          : null;

    if (!activeCurrency) {
      return {
        selectedWalletIds: wallets.map((w) => w._id.toString()),
        availableCurrencies,
        activeCurrency: null,
        requiresCurrencySelection: true,
        totalExpensesMinor: 0,
        transactionCount: 0,
        averageExpenseMinor: 0,
        categoryBreakdown: [],
        trendPoints: [],
        walletComparison: [],
      };
    }

    const matchingWallets = wallets.filter((w) => (w.currency as CurrencyCode) === activeCurrency);
    const matchingObjectIds = matchingWallets.map((w) => w._id);

    const dateFormat =
      query.granularity === 'daily'
        ? '%Y-%m-%d'
        : query.granularity === 'weekly'
          ? '%G-W%V'
          : query.granularity === 'monthly'
            ? '%Y-%m'
            : '%Y';

    const aggResult = await ExpenseModel.aggregate([
      {
        $match: {
          userId: userObjectId,
          walletId: { $in: matchingObjectIds },
          currency: activeCurrency,
          isDeleted: false,
          transactionDate: { $gte: bounds.startDate, $lte: bounds.endDate },
        },
      },
      {
        $facet: {
          categoryByWallet: [
            {
              $group: {
                _id: { category: '$category', walletId: '$walletId' },
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
          trend: [
            {
              $group: {
                _id: {
                  period: { $dateToString: { format: dateFormat, date: '$transactionDate', timezone } },
                },
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
            { $sort: { '_id.period': 1 } },
          ],
          walletTotals: [
            {
              $group: {
                _id: '$walletId',
                totalMinor: { $sum: '$amountMinor' },
                count: { $sum: 1 },
              },
            },
          ],
        },
      },
    ]);

    const facet = aggResult[0] ?? { categoryByWallet: [], trend: [], walletTotals: [] };

    // Merge identical categories across all selected wallets into a single category total
    const catMap = new Map<
      string,
      {
        category: string;
        totalMinor: number;
        count: number;
        walletBreakdown: Array<{ walletId: string; walletName: string; amountMinor: number; count: number }>;
      }
    >();

    let grandTotalMinor = 0;
    let grandCount = 0;

    for (const row of facet.categoryByWallet as Array<{
      _id: { category: string; walletId: mongoose.Types.ObjectId };
      totalMinor: number;
      count: number;
    }>) {
      const catName = String(row._id.category);
      const wId = row._id.walletId.toString();
      const amount = Number(row.totalMinor);
      const cnt = Number(row.count);

      grandTotalMinor += amount;
      grandCount += cnt;

      const existing = catMap.get(catName) ?? {
        category: catName,
        totalMinor: 0,
        count: 0,
        walletBreakdown: [],
      };
      existing.totalMinor += amount;
      existing.count += cnt;
      existing.walletBreakdown.push({
        walletId: wId,
        walletName: walletMap.get(wId)?.name ?? 'Wallet',
        amountMinor: amount,
        count: cnt,
      });
      catMap.set(catName, existing);
    }

    const categoryBreakdown: CombinedCategoryAnalyticsItemDTO[] = Array.from(catMap.values())
      .map((item) => ({
        category: item.category,
        color: getCategoryColor(item.category),
        currency: activeCurrency,
        totalMinor: item.totalMinor,
        count: item.count,
        percentage:
          grandTotalMinor > 0 ? Number(((item.totalMinor / grandTotalMinor) * 100).toFixed(1)) : 0,
        averageMinor: Math.round(item.totalMinor / Math.max(1, item.count)),
        walletBreakdown: item.walletBreakdown.sort((a, b) => b.amountMinor - a.amountMinor),
      }))
      .sort((a, b) => b.totalMinor - a.totalMinor);

    const trendPoints: ExpenseTrendPointDTO[] = (
      facet.trend as Array<{ _id: { period: string }; totalMinor: number; count: number }>
    ).map((r) => ({
      period: String(r._id.period),
      label: String(r._id.period),
      currency: activeCurrency,
      totalMinor: Number(r.totalMinor),
      count: Number(r.count),
    }));

    const walletTotalsMap = new Map(
      (
        facet.walletTotals as Array<{
          _id: mongoose.Types.ObjectId;
          totalMinor: number;
          count: number;
        }>
      ).map((r) => [r._id.toString(), { totalMinor: Number(r.totalMinor), count: Number(r.count) }])
    );

    const walletComparison = matchingWallets
      .map((w) => {
        const id = w._id.toString();
        const t = walletTotalsMap.get(id);
        return {
          walletId: id,
          walletName: w.name,
          currency: activeCurrency,
          totalMinor: t?.totalMinor ?? 0,
          count: t?.count ?? 0,
        };
      })
      .sort((a, b) => b.totalMinor - a.totalMinor);

    return {
      selectedWalletIds: wallets.map((w) => w._id.toString()),
      availableCurrencies,
      activeCurrency,
      requiresCurrencySelection: false,
      totalExpensesMinor: grandTotalMinor,
      transactionCount: grandCount,
      averageExpenseMinor: grandCount > 0 ? Math.round(grandTotalMinor / grandCount) : 0,
      categoryBreakdown,
      trendPoints,
      walletComparison,
    };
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
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [personal, groupExpenses] = await Promise.all([
      transactionService.listTransactions(userId, { limit }),
      GroupExpenseModel.find({
        isDeleted: false,
        status: 'active',
        'splits.userId': userObjectId,
      })
        .sort({ expenseDate: -1, createdAt: -1 })
        .limit(limit)
        .lean(),
    ]);

    const groupIds = Array.from(new Set(groupExpenses.map((e) => e.groupId.toString())));
    const groups =
      groupIds.length > 0
        ? await GroupModel.find({ _id: { $in: groupIds } })
            .select('_id name')
            .lean()
        : [];
    const groupNameMap = new Map(groups.map((g) => [g._id.toString(), g.name]));

    const groupShareItems = groupExpenses
      .map((e) => {
        const mySplit = e.splits.find((s) => s.userId.toString() === userId);
        if (!mySplit || mySplit.shareMinor <= 0) return null;
        return {
          id: e._id.toString(),
          type: 'group_expense_share' as const,
          title: e.title,
          amountMinor: mySplit.shareMinor,
          totalGroupAmountMinor: e.totalAmountMinor,
          currency: e.currency,
          transactionDate: e.expenseDate.toISOString(),
          walletId: '',
          groupId: e.groupId.toString(),
          groupName: groupNameMap.get(e.groupId.toString()) ?? 'Group',
          category: e.category,
          notes: e.notes,
          createdAt: e.createdAt.toISOString(),
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return [...personal, ...groupShareItems]
      .sort(
        (a, b) =>
          new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime() ||
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      )
      .slice(0, limit);
  },

  async getTopCategories(
    userId: string,
    query: { preset: DatePreset; startDate?: string; endDate?: string; limit?: number },
    now: Date = new Date()
  ) {
    const all = await this.getCategoryBreakdown(userId, query, now);
    return all.slice(0, query.limit ?? 5);
  },

  async getGroupActivityForUser(userId: string, limit = 50) {
    const userObjectId = new mongoose.Types.ObjectId(userId);
    const [groupExpenses, settlements] = await Promise.all([
      GroupExpenseModel.find({
        isDeleted: false,
        status: 'active',
        'splits.userId': userObjectId,
      })
        .sort({ expenseDate: -1, createdAt: -1 })
        .limit(limit)
        .lean(),
      GroupSettlementModel.find({
        fromUserId: userObjectId,
        status: 'completed',
      })
        .sort({ settledAt: -1, createdAt: -1 })
        .limit(limit)
        .lean(),
    ]);

    const groupIds = Array.from(
      new Set([
        ...groupExpenses.map((e) => e.groupId.toString()),
        ...settlements.map((s) => s.groupId.toString()),
      ])
    );
    const toUserIds = Array.from(new Set(settlements.map((s) => s.toUserId.toString())));

    const [groups, recipients] = await Promise.all([
      groupIds.length > 0
        ? GroupModel.find({ _id: { $in: groupIds } })
            .select('_id name')
            .lean()
        : [],
      toUserIds.length > 0
        ? UserModel.find({ _id: { $in: toUserIds } })
            .select('_id fullName')
            .lean()
        : [],
    ]);

    const groupNameMap = new Map(groups.map((g) => [g._id.toString(), g.name]));
    const recipientNameMap = new Map(recipients.map((u) => [u._id.toString(), u.fullName]));

    const shares = groupExpenses
      .map((e) => {
        const mySplit = e.splits.find((s) => s.userId.toString() === userId);
        if (!mySplit || mySplit.shareMinor <= 0) return null;
        return {
          id: e._id.toString(),
          kind: 'group_expense_share' as const,
          groupId: e.groupId.toString(),
          groupName: groupNameMap.get(e.groupId.toString()) ?? 'Group',
          title: e.title,
          category: e.category,
          amountMinor: mySplit.shareMinor,
          totalGroupAmountMinor: e.totalAmountMinor,
          currency: e.currency,
          date: e.expenseDate.toISOString(),
          notes: e.notes,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const paidSettlements = settlements.map((s) => ({
      id: s._id.toString(),
      kind: 'group_settlement' as const,
      groupId: s.groupId.toString(),
      groupName: groupNameMap.get(s.groupId.toString()) ?? 'Group',
      title: `Settled with ${recipientNameMap.get(s.toUserId.toString()) ?? 'Member'}`,
      category: 'Settlement',
      amountMinor: s.amountMinor,
      totalGroupAmountMinor: undefined,
      currency: s.currency,
      paymentMethod: s.paymentMethod ?? 'manual',
      date: s.settledAt.toISOString(),
      notes: s.notes,
    }));

    return [...shares, ...paidSettlements]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, limit);
  },

  async getGroupAnalytics(
    userId: string,
    query: {
      groupId?: string;
      preset?: DatePreset;
      startDate?: string;
      endDate?: string;
      currency?: string;
    },
    now: Date = new Date()
  ) {
    const { userObjectId, timezone } = await getUserContext(userId);
    const preset: DatePreset = query.preset ?? 'this_month';
    const bounds = getPeriodBounds(preset, timezone, now, query.startDate, query.endDate);

    const memberships = await GroupMemberModel.find({
      userId: userObjectId,
      status: 'active',
    })
      .select('groupId')
      .lean();
    const allowedGroupIds = memberships.map((m) => m.groupId.toString());

    const targetIds =
      query.groupId && mongoose.isValidObjectId(query.groupId) && allowedGroupIds.includes(query.groupId)
        ? [new mongoose.Types.ObjectId(query.groupId)]
        : allowedGroupIds.map((id) => new mongoose.Types.ObjectId(id));

    if (targetIds.length === 0) {
      return {
        availableCurrencies: [] as CurrencyCode[],
        activeCurrency: null as CurrencyCode | null,
        requiresCurrencySelection: false,
        totalGroupExpensesMinor: 0,
        myTotalShareMinor: 0,
        expenseCount: 0,
        categoryBreakdown: [] as Array<{
          category: string;
          color: string;
          totalMinor: number;
          count: number;
          percentage: number;
        }>,
        memberBreakdown: [] as Array<{
          userId: string;
          fullName: string;
          totalShareMinor: number;
          totalPaidMinor: number;
        }>,
      };
    }

    const groups = await GroupModel.find({ _id: { $in: targetIds } })
      .select('_id currency')
      .lean();
    const availableCurrencies = Array.from(
      new Set(groups.map((g) => g.currency as CurrencyCode))
    ).sort();

    const requestedCurr = query.currency as CurrencyCode | undefined;
    const activeCurrency: CurrencyCode | null =
      requestedCurr && availableCurrencies.includes(requestedCurr)
        ? requestedCurr
        : availableCurrencies.length === 1
          ? availableCurrencies[0]
          : null;

    if (!activeCurrency) {
      return {
        availableCurrencies,
        activeCurrency: null,
        requiresCurrencySelection: true,
        totalGroupExpensesMinor: 0,
        myTotalShareMinor: 0,
        expenseCount: 0,
        categoryBreakdown: [],
        memberBreakdown: [],
      };
    }

    const matchingGroupIds = groups
      .filter((g) => (g.currency as CurrencyCode) === activeCurrency)
      .map((g) => g._id);

    const expenses = await GroupExpenseModel.find({
      groupId: { $in: matchingGroupIds },
      currency: activeCurrency,
      isDeleted: false,
      status: 'active',
      expenseDate: { $gte: bounds.startDate, $lte: bounds.endDate },
    }).lean();

    let totalGroupExpensesMinor = 0;
    let myTotalShareMinor = 0;
    const catMap = new Map<string, { totalMinor: number; count: number }>();
    const memberShareMap = new Map<string, number>();
    const memberPaidMap = new Map<string, number>();

    for (const exp of expenses) {
      totalGroupExpensesMinor += exp.totalAmountMinor;
      const cat = catMap.get(exp.category) ?? { totalMinor: 0, count: 0 };
      cat.totalMinor += exp.totalAmountMinor;
      cat.count += 1;
      catMap.set(exp.category, cat);

      for (const s of exp.splits) {
        const uid = s.userId.toString();
        memberShareMap.set(uid, (memberShareMap.get(uid) ?? 0) + s.shareMinor);
        if (uid === userId) myTotalShareMinor += s.shareMinor;
      }

      if (exp.payers && exp.payers.length > 0) {
        for (const p of exp.payers) {
          const uid = p.userId.toString();
          memberPaidMap.set(uid, (memberPaidMap.get(uid) ?? 0) + p.amountMinor);
        }
      } else {
        const uid = exp.paidByUserId.toString();
        memberPaidMap.set(uid, (memberPaidMap.get(uid) ?? 0) + exp.totalAmountMinor);
      }
    }

    const allUserIds = Array.from(new Set([...memberShareMap.keys(), ...memberPaidMap.keys()]));
    const users =
      allUserIds.length > 0
        ? await UserModel.find({ _id: { $in: allUserIds } })
            .select('_id fullName')
            .lean()
        : [];
    const nameMap = new Map(users.map((u) => [u._id.toString(), u.fullName]));

    const categoryBreakdown = Array.from(catMap.entries())
      .map(([category, v]) => ({
        category,
        color: getCategoryColor(category),
        totalMinor: v.totalMinor,
        count: v.count,
        percentage:
          totalGroupExpensesMinor > 0
            ? Number(((v.totalMinor / totalGroupExpensesMinor) * 100).toFixed(1))
            : 0,
      }))
      .sort((a, b) => b.totalMinor - a.totalMinor);

    const memberBreakdown = allUserIds
      .map((uid) => ({
        userId: uid,
        fullName: nameMap.get(uid) ?? 'Member',
        totalShareMinor: memberShareMap.get(uid) ?? 0,
        totalPaidMinor: memberPaidMap.get(uid) ?? 0,
      }))
      .sort((a, b) => b.totalShareMinor - a.totalShareMinor);

    return {
      availableCurrencies,
      activeCurrency,
      requiresCurrencySelection: false,
      totalGroupExpensesMinor,
      myTotalShareMinor,
      expenseCount: expenses.length,
      categoryBreakdown,
      memberBreakdown,
    };
  },
};
