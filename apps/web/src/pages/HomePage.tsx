import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { RefreshCw, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, fromMinorUnits } from '@hisabsetu/calculations';
import { PAYMENT_METHOD_LABELS, type CurrencyCode } from '@hisabsetu/constants';
import type { CurrencyAmountDTO } from '@hisabsetu/shared';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import { useAuth } from '@/context/AuthContext';
import { dashboardApi } from '@/services/dashboardApi';

const CHART_COLORS = ['#14243D', '#243B5A', '#16834A', '#9DB9DC', '#D99A32', '#D84C4C', '#718078'];

function CurrencyTotals({
  items,
  fallbackCurrency,
}: {
  items: CurrencyAmountDTO[];
  fallbackCurrency: CurrencyCode;
}) {
  if (!items || items.length === 0) {
    return <span className="tabular-nums">{formatCurrency(0, fallbackCurrency)}</span>;
  }
  return (
    <div className="space-y-0.5 tabular-nums">
      {items.map((item) => (
        <div key={item.currency}>{formatCurrency(item.amountMinor, item.currency)}</div>
      ))}
    </div>
  );
}

export function HomePage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const preferredCurrency = user?.preferredCurrency ?? 'INR';

  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const filterParams = useMemo(
    () => ({
      preset,
      startDate: preset === 'custom' ? customStart || undefined : undefined,
      endDate: preset === 'custom' ? customEnd || undefined : undefined,
    }),
    [preset, customStart, customEnd]
  );

  const canRunCustom = preset !== 'custom' || (Boolean(customStart) && Boolean(customEnd));

  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'overview'],
    queryFn: () => dashboardApi.getOverview(),
  });

  const trendQuery = useQuery({
    queryKey: ['dashboard', 'trend', { ...filterParams, granularity }],
    queryFn: () => dashboardApi.getExpenseTrend({ ...filterParams, granularity }),
    enabled: canRunCustom,
  });

  const categoryQuery = useQuery({
    queryKey: ['dashboard', 'categories', filterParams],
    queryFn: () => dashboardApi.getCategoryBreakdown(filterParams),
    enabled: canRunCustom,
  });

  const walletQuery = useQuery({
    queryKey: ['dashboard', 'wallets', filterParams],
    queryFn: () => dashboardApi.getWalletOverview(filterParams),
    enabled: canRunCustom,
  });

  const paymentQuery = useQuery({
    queryKey: ['dashboard', 'payments', filterParams],
    queryFn: () => dashboardApi.getPaymentBreakdown(filterParams),
    enabled: canRunCustom,
  });

  const recentQuery = useQuery({
    queryKey: ['dashboard', 'recent'],
    queryFn: () => dashboardApi.getRecentTransactions(8),
  });

  const overview = overviewQuery.data;
  const trendData = useMemo(
    () =>
      (trendQuery.data?.points ?? []).map((p) => ({
        label: p.label,
        amount: fromMinorUnits(p.totalMinor, p.currency),
        currency: p.currency,
        count: p.count,
      })),
    [trendQuery.data]
  );

  const categoryData = categoryQuery.data?.items ?? [];
  const paymentData = useMemo(
    () =>
      (paymentQuery.data?.items ?? []).map((p) => ({
        name: PAYMENT_METHOD_LABELS[p.paymentMethod],
        amount: fromMinorUnits(p.totalMinor, p.currency),
        count: p.count,
        currency: p.currency,
      })),
    [paymentQuery.data]
  );

  const handleRefresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  return (
    <div className="space-y-6">
      {/* Section 1: Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">
            Welcome back, {user?.fullName ?? 'User'}
          </h1>
          <p className="text-sm text-ink-muted">
            {new Date().toLocaleDateString(undefined, {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
            })}{' '}
            • Timezone: {overview?.timezone ?? 'Asia/Kolkata'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
            className="rounded-xl border border-border bg-surface px-3 py-2 text-sm font-medium text-ink outline-none focus:border-primary"
          >
            <option value="today">Today</option>
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="this_year">This Year</option>
            <option value="custom">Custom Range</option>
          </select>

          {preset === 'custom' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs"
              />
            </div>
          )}

          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            <RefreshCw className={`h-4 w-4 ${overviewQuery.isFetching ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Section 2: Financial Overview Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-primary p-5 text-white dark:text-navy-deep shadow-card">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-emerald-100">
              Total Wallet Balance
            </span>
            <Wallet className="h-4 w-4 text-emerald-200" />
          </div>
          <div className="mt-2 font-heading text-2xl font-bold">
            <CurrencyTotals
              items={overview?.walletBalancesByCurrency ?? []}
              fallbackCurrency={preferredCurrency}
            />
          </div>
          <p className="mt-1 text-xs text-emerald-100">
            {overview?.activeWalletsCount ?? 0} active wallets
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
            Today&apos;s Expenses
          </p>
          <div className="mt-2 font-heading text-2xl font-bold text-ink">
            <CurrencyTotals
              items={overview?.todayExpensesByCurrency ?? []}
              fallbackCurrency={preferredCurrency}
            />
          </div>
          <p className="mt-1 text-xs text-ink-muted">
            Total txns: {overview?.totalTransactionsCount ?? 0}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
            This Month&apos;s Expenses
          </p>
          <div className="mt-2 font-heading text-2xl font-bold text-ink">
            <CurrencyTotals
              items={overview?.monthExpensesByCurrency ?? []}
              fallbackCurrency={preferredCurrency}
            />
          </div>
          {overview?.periodComparison?.[0] && (
            <p className="mt-1 inline-flex items-center gap-1 text-xs text-ink-muted">
              {overview.periodComparison[0].trend === 'up' && (
                <TrendingUp className="h-3.5 w-3.5 text-red-600" />
              )}
              {overview.periodComparison[0].trend === 'down' && (
                <TrendingDown className="h-3.5 w-3.5 text-emerald-600" />
              )}
              {overview.periodComparison[0].label}
            </p>
          )}
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <p className="text-xs font-medium uppercase tracking-wider text-ink-muted">
            This Year&apos;s Expenses
          </p>
          <div className="mt-2 font-heading text-2xl font-bold text-ink">
            <CurrencyTotals
              items={overview?.yearExpensesByCurrency ?? []}
              fallbackCurrency={preferredCurrency}
            />
          </div>
          <div className="mt-1 text-xs text-ink-muted">
            Avg daily (month):{' '}
            <CurrencyTotals
              items={overview?.averageDailyExpenseByCurrency ?? []}
              fallbackCurrency={preferredCurrency}
            />
          </div>
        </div>
      </div>

      {/* Section 3 & 4: Expense Trend + Category Donut */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-heading text-lg font-bold text-ink">Expense Trend</h2>
            <div className="inline-flex rounded-xl border border-border p-0.5 text-xs">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGranularity(g)}
                  className={`rounded-lg px-2.5 py-1 font-semibold capitalize ${
                    granularity === g ? 'bg-primary text-white dark:text-navy-deep' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {g}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 h-64">
            {trendData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-ink-muted">
                No expenses in the selected period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="amount"
                    stroke="#14243D"
                    strokeWidth={2.5}
                    dot={{ r: 3 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-heading text-lg font-bold text-ink">Category Analysis</h2>
          {categoryData.length === 0 ? (
            <div className="flex h-64 items-center justify-center text-sm text-ink-muted">
              No category data yet.
            </div>
          ) : (
            <>
              <div className="mt-2 h-44">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryData.map((c) => ({
                        name: c.category,
                        value: fromMinorUnits(c.totalMinor, c.currency),
                      }))}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={45}
                      outerRadius={70}
                      paddingAngle={2}
                    >
                      {categoryData.map((c, idx) => (
                        <Cell key={`${c.category}_${c.currency}`} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 space-y-1.5">
                {categoryData.slice(0, 5).map((c, idx) => (
                  <Link
                    key={`${c.category}_${c.currency}`}
                    to={`/expenses?category=${encodeURIComponent(c.category)}`}
                    className="flex items-center justify-between text-xs hover:text-primary"
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: CHART_COLORS[idx % CHART_COLORS.length] }}
                      />
                      {c.category}
                    </span>
                    <span className="font-semibold">
                      {formatCurrency(c.totalMinor, c.currency)} ({c.percentage}%)
                    </span>
                  </Link>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Section 5 & 6: Wallet Overview + Payment Analysis */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-bold text-ink">Wallet Overview</h2>
            <Link to="/wallets" className="text-xs font-semibold text-primary hover:underline">
              Manage wallets
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {(walletQuery.data?.wallets ?? []).filter((w) => !w.isArchived).length === 0 ? (
              <p className="text-sm text-ink-muted">No active wallets.</p>
            ) : (
              (walletQuery.data?.wallets ?? [])
                .filter((w) => !w.isArchived)
                .map((w) => (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-xl border border-gray-100 bg-background p-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-ink">{w.name}</p>
                      <p className="text-xs text-ink-muted">
                        Spent in period: {formatCurrency(w.totalExpensesMinor, w.currency)} (
                        {w.expenseCount} txns)
                      </p>
                    </div>
                    <p className="font-heading text-sm font-bold text-primary">
                      {formatCurrency(w.currentBalanceMinor, w.currency)}
                    </p>
                  </div>
                ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-heading text-lg font-bold text-ink">Payment Method Breakdown</h2>
          <div className="mt-4 h-56">
            {paymentData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-sm text-ink-muted">
                No payment method data in this period.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={paymentData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="#14243D" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Section 7 & 8: Recent Activity + Spending Insights */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card lg:col-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-bold text-ink">Recent Activity</h2>
            <Link to="/expenses" className="text-xs font-semibold text-primary hover:underline">
              View all
            </Link>
          </div>
          <div className="mt-3 divide-y divide-gray-100">
            {(recentQuery.data?.items ?? []).length === 0 ? (
              <p className="py-4 text-sm text-ink-muted">No recent transactions.</p>
            ) : (
              (recentQuery.data?.items ?? []).map((item) => (
                <div key={`${item.type}_${item.id}`} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.title}</p>
                    <p className="text-xs text-ink-muted">
                      {item.type === 'wallet_transfer' ? 'Wallet Transfer' : item.category} •{' '}
                      {item.walletName ?? 'Wallet'} •{' '}
                      {new Date(item.transactionDate).toLocaleDateString()}
                    </p>
                  </div>
                  <span className="font-heading text-sm font-bold text-ink">
                    {item.type === 'wallet_transfer' ? '' : '-'}
                    {formatCurrency(item.amountMinor, item.currency)}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-heading text-lg font-bold text-ink">Spending Insights</h2>
          <ul className="mt-3 space-y-2.5 text-sm text-ink-muted">
            {(overview?.insights ?? []).length === 0 ? (
              <li>Record expenses to see factual spending insights.</li>
            ) : (
              overview?.insights.map((ins, i) => (
                <li key={i} className="rounded-xl bg-background p-3 text-xs text-ink">
                  {ins}
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
  );
}
