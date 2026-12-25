import { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, fromMinorUnits } from '@hisabsetu/calculations';
import type { CurrencyCode } from '@hisabsetu/constants';
import type { GroupDTO } from '@hisabsetu/shared';
import type { DatePreset } from '@hisabsetu/validation';
import { dashboardApi } from '@/services/dashboardApi';

export function GroupAnalyticsSection({ groups }: { groups: GroupDTO[] }) {
  const [selectedGroupId, setSelectedGroupId] = useState<string>('');
  const [preset, setPreset] = useState<DatePreset>('this_month');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [selectedCurrency, setSelectedCurrency] = useState('');

  const canQuery =
    groups.length > 0 &&
    (preset !== 'custom' || (Boolean(customStart) && Boolean(customEnd)));

  const analyticsQuery = useQuery({
    queryKey: [
      'dashboard',
      'group-analytics',
      {
        groupId: selectedGroupId || undefined,
        preset,
        customStart: preset === 'custom' ? customStart : undefined,
        customEnd: preset === 'custom' ? customEnd : undefined,
        currency: selectedCurrency || undefined,
      },
    ],
    queryFn: () =>
      dashboardApi.getGroupAnalytics({
        groupId: selectedGroupId || undefined,
        preset,
        startDate: preset === 'custom' ? customStart || undefined : undefined,
        endDate: preset === 'custom' ? customEnd || undefined : undefined,
        currency: selectedCurrency || undefined,
      }),
    enabled: canQuery,
    placeholderData: keepPreviousData,
  });

  if (groups.length === 0) return null;

  const data = analyticsQuery.data;
  const activeCurrency: CurrencyCode = data?.activeCurrency ?? groups[0].currency;

  return (
    <section className="hs-sheet rounded-3xl p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-heading text-lg font-bold text-ink">
            Group Expense Analytics
          </h2>
          <p className="text-xs text-ink-muted">
            Accurate category pie chart and member share vs paid comparison for any group.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select group"
            value={selectedGroupId}
            onChange={(e) => {
              setSelectedGroupId(e.target.value);
              setSelectedCurrency('');
            }}
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink"
          >
            <option value="">All Groups</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.currency})
              </option>
            ))}
          </select>

          <select
            aria-label="Group analytics time period"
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
                aria-label="Group start date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
              <input
                type="date"
                aria-label="Group end date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                className="rounded-xl border border-border bg-surface px-2.5 py-1.5 text-xs text-ink"
              />
            </>
          )}
        </div>
      </div>

      {data?.requiresCurrencySelection && data.availableCurrencies.length > 1 && (
        <div className="mt-4 rounded-2xl border border-warning/40 bg-warning/10 p-4">
          <p className="text-sm font-semibold text-ink">
            Selected groups use multiple currencies ({data.availableCurrencies.join(', ')})
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {data.availableCurrencies.map((curr) => (
              <button
                key={curr}
                type="button"
                onClick={() => setSelectedCurrency(curr)}
                className="rounded-xl border border-border bg-surface px-3 py-1 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                Analyze {curr}
              </button>
            ))}
          </div>
        </div>
      )}

      {!data?.requiresCurrencySelection && (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">
                Total Group Expenses
              </p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {formatCurrency(data?.totalGroupExpensesMinor ?? 0, activeCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">Your Total Share</p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {formatCurrency(data?.myTotalShareMinor ?? 0, activeCurrency)}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-background/50 p-3.5">
              <p className="text-[11px] font-medium uppercase text-ink-muted">Group Expenses</p>
              <p className="mt-1 font-heading text-xl font-bold text-ink tabular-nums">
                {data?.expenseCount ?? 0}
              </p>
            </div>
          </div>

          {analyticsQuery.isLoading ? (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
              <div className="h-64 animate-pulse rounded-2xl bg-surface-muted" />
            </div>
          ) : (data?.expenseCount ?? 0) === 0 ? (
            <div className="mt-5 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-ink-muted">
              No group expenses found for this selection and period.
            </div>
          ) : (
            <div className="mt-5 grid gap-4 lg:grid-cols-12">
              {/* Category Pie Chart */}
              <div className="rounded-2xl border border-border bg-background/40 p-4 lg:col-span-5">
                <h3 className="font-heading text-sm font-bold text-ink">
                  Category Breakdown
                </h3>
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
                      >
                        {(data?.categoryBreakdown ?? []).map((item) => (
                          <Cell key={item.category} fill={item.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value: number) => formatCurrency(value, activeCurrency)}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="mt-2 max-h-36 space-y-1 overflow-y-auto text-xs">
                  {(data?.categoryBreakdown ?? []).map((c) => (
                    <div key={c.category} className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: c.color }}
                        />
                        <span className="truncate font-medium text-ink">{c.category}</span>
                      </span>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {formatCurrency(c.totalMinor, activeCurrency)} ({c.percentage}%)
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Member Share vs Paid Bar Chart */}
              <div className="rounded-2xl border border-border bg-background/40 p-4 lg:col-span-7">
                <h3 className="font-heading text-sm font-bold text-ink">
                  Member Share vs Paid ({activeCurrency})
                </h3>
                <div className="mt-3 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={(data?.memberBreakdown ?? []).map((m) => ({
                        name: m.fullName,
                        Paid: fromMinorUnits(m.totalPaidMinor, activeCurrency),
                        Share: fromMinorUnits(m.totalShareMinor, activeCurrency),
                      }))}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 11 }} />
                      <Tooltip
                        formatter={(value: number) => `${activeCurrency} ${value.toFixed(2)}`}
                      />
                      <Legend />
                      <Bar dataKey="Paid" fill="#10B981" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Share" fill="#2563EB" radius={[6, 6, 0, 0]} />
                    </BarChart>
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
