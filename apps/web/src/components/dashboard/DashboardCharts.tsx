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
import { fromMinorUnits } from '@hisabsetu/calculations';
import { PAYMENT_METHOD_LABELS } from '@hisabsetu/constants';
import type {
  CategoryBreakdownItemDTO,
  ExpenseTrendPointDTO,
  PaymentBreakdownItemDTO,
} from '@hisabsetu/shared';
import type { TrendGranularity } from '@hisabsetu/validation';

const CHART_COLORS = ['#A3F738', '#11161A', '#334155', '#64748B', '#D99A32', '#D84C4C', '#94A3B8'];

export function DashboardCharts({
  granularity,
  onGranularityChange,
  trendPoints,
  categories,
  payments,
}: {
  granularity: TrendGranularity;
  onGranularityChange: (g: TrendGranularity) => void;
  trendPoints: ExpenseTrendPointDTO[];
  categories: CategoryBreakdownItemDTO[];
  payments: PaymentBreakdownItemDTO[];
}) {
  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border bg-background/50 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-base font-bold text-ink">Expense Trend</h2>
          <div className="flex rounded-full border border-border bg-surface p-0.5 text-xs">
            {(['daily', 'weekly', 'monthly', 'yearly'] as TrendGranularity[]).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onGranularityChange(g)}
                className={`rounded-full px-3 py-1 font-medium capitalize transition-colors ${
                  granularity === g ? 'hs-pill-active' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 h-60">
          {trendPoints.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-ink-muted">
              No expenses in the selected period.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={trendPoints.map((item) => ({
                  ...item,
                  amount: fromMinorUnits(item.totalMinor, item.currency),
                }))}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="#11161A"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#A3F738', stroke: '#11161A', strokeWidth: 1.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-border bg-background/50 p-4">
          <h3 className="font-heading text-sm font-bold text-ink">Category Breakdown</h3>
          <div className="mt-3 h-48">
            {categories.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                No category data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categories.map((c) => ({
                      name: c.category,
                      value: fromMinorUnits(c.totalMinor, c.currency),
                    }))}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={40}
                    outerRadius={68}
                  >
                    {categories.map((c, idx) => (
                      <Cell key={c.category} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-border bg-background/50 p-4">
          <h3 className="font-heading text-sm font-bold text-ink">Payment Methods</h3>
          <div className="mt-3 h-48">
            {payments.length === 0 ? (
              <div className="flex h-full items-center justify-center text-xs text-ink-muted">
                No payment data yet.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={payments.map((p) => ({
                    name: PAYMENT_METHOD_LABELS[p.paymentMethod],
                    amount: fromMinorUnits(p.totalMinor, p.currency),
                  }))}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Bar dataKey="amount" fill="#181F25" radius={[8, 8, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
