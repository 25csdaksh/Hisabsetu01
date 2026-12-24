import {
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
import { fromMinorUnits } from '@hisabsetu/calculations';
import { getCategoryColor, PAYMENT_METHOD_LABELS } from '@hisabsetu/constants';
import type {
  CategoryBreakdownItemDTO,
  PaymentBreakdownItemDTO,
} from '@hisabsetu/shared';

export function DashboardCharts({
  categories,
  payments,
}: {
  categories: CategoryBreakdownItemDTO[];
  payments: PaymentBreakdownItemDTO[];
}) {
  return (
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
                  {categories.map((c) => (
                    <Cell key={c.category} fill={getCategoryColor(c.category)} />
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
  );
}
