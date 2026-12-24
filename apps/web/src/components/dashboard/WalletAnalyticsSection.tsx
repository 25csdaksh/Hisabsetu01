import { useMemo, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useNavigate } from 'react-router-dom';
import { formatCurrency, fromMinorUnits } from '@hisabsetu/calculations';
import { getCategoryColor, type CurrencyCode } from '@hisabsetu/constants';
import type { CombinedCategoryAnalyticsItemDTO, WalletAnalyticsItemDTO } from '@hisabsetu/shared';
import type { DatePreset, TrendGranularity } from '@hisabsetu/validation';
import { dashboardApi } from '@/services/dashboardApi';

function CategoryTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload: CombinedCategoryAnalyticsItemDTO }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0].payload;
  return (
    <div className="max-w-xs rounded-xl border border-border bg-surface p-3 text-xs shadow-lg">
      <div className="flex items-center gap-2 font-semibold text-ink">
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ backgroundColor: item.color }}
        />
        <span>{item.category}</span>
      </div>
      <p className="mt-1 font-heading text-sm font-bold text-ink tabular-nums">
        {formatCurrency(item.totalMinor, item.currency)} ({item.percentage}%)
      </p>
      <p className="text-[11px] text-ink-muted">{item.count} transaction(s)</p>
      {item.walletBreakdown.length > 0 && (
        <div className="mt-2 space-y-1 border-t border-border pt-1.5">
          <p className="text-[10px] font-semibold uppercase text-ink-muted">Wallet Breakdown</p>
          {item.walletBreakdown.map((wb) => (
            <div key={wb.walletId} className="flex items-center justify-between gap-3 text-[11px]">
              <span className="truncate text-ink-muted">{wb.walletName}</span>
              <span className="font-medium text-ink tabular-nums">
                {formatCurrency(wb.amountMinor, item.currency)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function WalletAnalyticsSection({ wallets }: { wallets: WalletAnalyticsItemDTO[] }) {
  const navigate = useNavigate();
  const activeWallets = useMemo(() => wallets.filter((w) => !w.isArchived), [wallets]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [granularity, setGranularity] = useState<TrendGranularity>('daily');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState<string>('');

  const effectiveSelectedIds = useMemo(() => {
    const valid = selectedIds.filter((id) => activeWallets.some((w) => w.id === id));
    return valid.length > 0 ? valid : activeWallets.map((w) => w.id);
  }, [selectedIds, activeWallets]);

  const canQuery =
    activeWallets.length > 0 &&
    (preset !== 'custom' || (Boolean(customStart) && Boolean(customEnd)));

  const analyticsQuery = useQuery({
    queryKey: [
      'dashboard',
      'wallet-analytics',
      {
        walletIds: effectiveSelectedIds,
        preset,
        granularity,
        customStart: preset === 'custom' ? customStart : undefined,
        customEnd: preset === 'custom' ? customEnd : undefined,
        currency: selectedCurrency || undefined,
      },
    ],
    queryFn: () =>
      dashboardApi.getWalletAnalytics({
        walletIds: effectiveSelectedIds,
        preset,
        granularity,
        startDate: preset === 'custom' ? customStart || undefined : undefined,
        endDate: preset === 'custom' ? customEnd || undefined : undefined,
        currency: selectedCurrency || undefined,
      }),
    enabled: canQuery,
    placeholderData: keepPreviousData,
  });

  const data = analyticsQuery.data;

  const toggleWallet = (id: string) => {
    setSelectedIds((prev) => {
      const base = prev.length === 0 ? activeWallets.map((w) => w.id) : prev;
      if (base.includes(id)) {
        const next = base.filter((x) => x !== id);
        return next.length > 0 ? next : [id];
      }
      return [...base, id];
    });
  };

  const selectAll = () => setSelectedIds(activeWallets.map((w) => w.id));
  const clearSelection = () => {
    if (activeWallets.length > 0) setSelectedIds([activeWallets[0].id]);
  };

  const handleCategoryClick = (category: string) => {
    const params = new URLSearchParams();
    params.set('category', category);
    if (effectiveSelectedIds.length === 1) {
      params.set('walletId', effectiveSelectedIds[0]);
    }
    navigate(`/expenses?${params.toString()}`);
  };

  if (activeWallets.length === 0) {
    return null;
  }

  const activeCurrency: CurrencyCode = data?.activeCurrency ?? activeWallets[0].currency;
  const chartTrendData = (data?.trendPoints ?? []).map((p) => ({
    ...p,
    amount: fromMinorUnits(p.totalMinor, p.currency),
  }));

  return (
    <section className="hs-sheet rounded-3xl p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-heading text-lg font-bold text-ink">
            Wallet-Wise Analytics &amp; Category Graphs
          </h2>
          <p className="text-xs text-ink-muted">
            Select one or multiple wallets to inspect individual or merged category spending
            (transfers and deleted expenses excluded).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Analytics time period"
            value={preset}
            onChange={(e) => setPreset(e.target.value as DatePreset)}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          >
            <option value="this_week">This Week</option>
            <option value="this_month">This Month</option>
            <option value="last_month">Last Month</option>
            <option value="last_3_months">Last 3 Months</option>
            <option value="this_year">This Year</option>
            <option value="custom">Custom Range</option>
          </select>

          {preset === 'custom' && (
            <>
              <input
                type="date"
                aria-label="Start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="date"
                aria-label="End date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </>
          )}

          <div className="flex rounded-xl border border-border bg-surface p-0.5 text-xs">
            {(['daily', 'weekly', 'monthly', 'yearly'] as TrendGranularity[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGranularity(g)}
                className={`rounded-lg px-2.5 py-1 font-medium capitalize transition-colors ${
                  granularity === g ? 'hs-pill-active' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Wallet Selector */}
      <div className="mt-4 rounded-2xl border border-border bg-background/60 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-ink">
            Wallets ({effectiveSelectedIds.length} of {activeWallets.length} selected)
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={selectAll}
              className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
            >
              Clear Selection
            </button>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-2">
          {activeWallets.map((w) => {
            const isSelected = effectiveSelectedIds.includes(w.id);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => toggleWallet(w.id)}
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-all ${
                  isSelected
                    ? 'border-primary bg-primary text-white dark:text-navy-deep shadow-sm'
                    : 'border-border bg-surface text-ink-muted hover:border-primary/40 hover:text-ink'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: w.color || '#10B981' }}
                />
                <span>{w.name}</span>
                <span className="opacity-75 text-[10px]">({w.currency})</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Multi-Currency Safety Guard */}
      {data?.requiresCurrencySelection && data.availableCurrencies.length > 1 && (
        <div className="mt-4 rounded-2xl border border-warning/40 bg-warning/10 p-4">
          <p className="text-sm font-semibold text-ink">
            Selected wallets contain multiple currencies ({data.availableCurrencies.join(', ')})
          </p>
          <p className="mt-1 text-xs text-ink-muted">
            To avoid inaccurate totals, choose one currency to analyze at a time:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {data.availableCurrencies.map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => setSelectedCurrency(curr)}
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                  selectedCurrency === curr
                    ? 'bg-primary text-white dark:text-navy-deep'
                    : 'border border-border bg-surface text-ink hover:bg-surface-muted'
                }`}
              >
                Analyze {curr}
              </button>
            ))}
          </div>
        </div>
      )}

      {!data?.requiresCurrencySelection && (
        <>
          {/* Summary Metrics */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">Total Expenses</p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {formatCurrency(data?.totalExpensesMinor ?? 0, activeCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">Transactions</p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {data?.transactionCount ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">Average Expense</p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {formatCurrency(data?.averageExpenseMinor ?? 0, activeCurrency)}
              </p>
            </div>
          </div>

          {analyticsQuery.isLoading ? (
            <div className="mt-5 grid gap-4 lg:grid-cols-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
              ))}
            </div>
          ) : (data?.categoryBreakdown.length ?? 0) === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-ink-muted">
              No personal expenses found for the selected wallet(s) and date range.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-12">
              {/* 1. Category-wise Donut Chart (Merged across selected wallets) */}
              <div className="rounded-2xl border border-border bg-background/40 p-4 lg:col-span-5">
                <div className="flex items-center justify-between">
                  <h3 className="font-heading text-sm font-bold text-ink">
                    Category Distribution
                  </h3>
                  <span className="text-[10px] text-ink-muted">Click slice to filter</span>
                </div>
                <div className="mt-2 h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data?.categoryBreakdown ?? []}
                        dataKey="totalMinor"
                        nameKey="category"
                        innerRadius={48}
                        outerRadius={80}
                        paddingAngle={2}
                        onClick={(entry: CombinedCategoryAnalyticsItemDTO) =>
                          handleCategoryClick(entry.category)
                        }
                        className="cursor-pointer outline-none"
                      >
                        {(data?.categoryBreakdown ?? []).map((item) => (
                          <Cell
                            key={item.category}
                            fill={item.color || getCategoryColor(item.category)}
                          />
                        ))}
                      </Pie>
                      <Tooltip content={<CategoryTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                {/* Clickable Legend */}
                <div className="mt-2 grid max-h-36 gap-1.5 overflow-y-auto pr-1 text-xs">
                  {(data?.categoryBreakdown ?? []).map((item) => (
                    <button
                      key={item.category}
                      type="button"
                      onClick={() => handleCategoryClick(item.category)}
                      className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition-colors hover:bg-surface-muted"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: item.color }}
                        />
                        <span className="truncate font-medium text-ink">{item.category}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {formatCurrency(item.totalMinor, item.currency)} ({item.percentage}%)
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* 2. Trend Area Chart */}
              <div className="rounded-2xl border border-border bg-background/40 p-4 lg:col-span-7">
                <h3 className="font-heading text-sm font-bold text-ink">
                  Expense Trend ({activeCurrency})
                </h3>
                <div className="mt-3 h-52">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartTrendData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: number) => [
                          `${activeCurrency} ${value.toFixed(2)}`,
                          'Expenses',
                        ]}
                      />
                      <Area
                        type="monotone"
                        dataKey="amount"
                        stroke="#2563EB"
                        fill="#2563EB"
                        fillOpacity={0.15}
                        strokeWidth={2}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                {/* 3. Category or Wallet Comparison Bar Chart */}
                <h3 className="mt-4 font-heading text-sm font-bold text-ink">
                  {(data?.walletComparison.length ?? 0) > 1
                    ? 'Wallet Comparison'
                    : 'Category Comparison'}
                </h3>
                <div className="mt-2 h-44">
                  <ResponsiveContainer width="100%" height="100%">
                    {(data?.walletComparison.length ?? 0) > 1 ? (
                      <BarChart
                        data={(data?.walletComparison ?? []).map((wc) => ({
                          name: wc.walletName,
                          amount: fromMinorUnits(wc.totalMinor, wc.currency),
                          walletId: wc.walletId,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value: number) => [
                            `${activeCurrency} ${value.toFixed(2)}`,
                            'Total',
                          ]}
                        />
                        <Bar
                          dataKey="amount"
                          fill="#10B981"
                          radius={[6, 6, 0, 0]}
                          className="cursor-pointer"
                          onClick={(barData: { walletId?: string }) => {
                            if (barData.walletId) navigate(`/expenses?walletId=${barData.walletId}`);
                          }}
                        />
                      </BarChart>
                    ) : (
                      <BarChart
                        data={(data?.categoryBreakdown ?? []).map((c) => ({
                          name: c.category,
                          amount: fromMinorUnits(c.totalMinor, c.currency),
                          color: c.color,
                        }))}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip
                          formatter={(value: number) => [
                            `${activeCurrency} ${value.toFixed(2)}`,
                            'Total',
                          ]}
                        />
                        <Bar dataKey="amount" radius={[6, 6, 0, 0]}>
                          {(data?.categoryBreakdown ?? []).map((c) => (
                            <Cell key={c.category} fill={c.color} />
                          ))}
                        </Bar>
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
