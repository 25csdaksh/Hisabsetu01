import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { formatCurrency, fromMinorUnits } from '@hisabsetu/calculations';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@hisabsetu/constants';
import { dashboardApi } from '@/services/dashboardApi';
import { financeApi } from '@/services/financeApi';

type ReportType = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';

export function ReportsPage() {
  const [reportType, setReportType] = useState<ReportType>('monthly');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [category, setCategory] = useState('');
  const [walletId, setWalletId] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived: true }],
    queryFn: () => financeApi.listWallets({ includeArchived: true }),
  });

  const canFetch = reportType !== 'custom' || (Boolean(startDate) && Boolean(endDate));

  const reportQuery = useQuery({
    queryKey: [
      'reports',
      { reportType, startDate, endDate, category, walletId, paymentMethod, search, page },
    ],
    queryFn: () =>
      dashboardApi.getReport({
        reportType,
        startDate: reportType === 'custom' ? startDate : undefined,
        endDate: reportType === 'custom' ? endDate : undefined,
        category: category || undefined,
        walletId: walletId || undefined,
        paymentMethod: paymentMethod || undefined,
        search: search.trim() || undefined,
        page,
        limit: 15,
      }),
    enabled: canFetch,
  });

  const report = reportQuery.data;
  const trendData = (report?.trend ?? []).map((t) => ({
    label: t.label,
    amount: fromMinorUnits(t.totalMinor, t.currency),
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Financial Reports</h1>
          <p className="text-sm text-ink-muted">
            Analyze daily, weekly, monthly, and yearly personal expenses.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-gray-200 bg-surface p-1 text-xs">
          {(['daily', 'weekly', 'monthly', 'yearly', 'custom'] as const).map((rt) => (
            <button
              key={rt}
              type="button"
              onClick={() => {
                setReportType(rt);
                setPage(1);
              }}
              className={`rounded-lg px-3 py-1.5 font-semibold capitalize ${
                reportType === rt ? 'bg-primary text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {rt}
            </button>
          ))}
        </div>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-emerald-900/10 bg-surface p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-5">
        {reportType === 'custom' && (
          <>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
            />
          </>
        )}

        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search keyword..."
          className="rounded-xl border border-gray-300 px-3 py-2 text-sm outline-none focus:border-primary"
        />

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Categories</option>
          {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
            <option key={c.key} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          value={walletId}
          onChange={(e) => {
            setWalletId(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Wallets</option>
          {(walletsQuery.data?.wallets ?? []).map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>

        <select
          value={paymentMethod}
          onChange={(e) => {
            setPaymentMethod(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
        >
          <option value="">All Payment Methods</option>
          {PAYMENT_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {PAYMENT_METHOD_LABELS[pm]}
            </option>
          ))}
        </select>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl bg-primary p-5 text-white shadow-sm">
          <p className="text-xs uppercase tracking-wider text-emerald-100">Period Total</p>
          <div className="mt-2 font-heading text-2xl font-bold">
            {report?.totalsByCurrency.length
              ? report.totalsByCurrency.map((t) => (
                  <div key={t.currency}>{formatCurrency(t.amountMinor, t.currency)}</div>
                ))
              : formatCurrency(0, 'INR')}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
          <p className="text-xs uppercase tracking-wider text-ink-muted">Transactions</p>
          <p className="mt-2 font-heading text-2xl font-bold text-ink">
            {report?.transactionCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
          <p className="text-xs uppercase tracking-wider text-ink-muted">Daily Average</p>
          <div className="mt-2 font-heading text-2xl font-bold text-ink">
            {report?.averageDailyByCurrency.length
              ? report.averageDailyByCurrency.map((t) => (
                  <div key={t.currency}>{formatCurrency(t.amountMinor, t.currency)}</div>
                ))
              : formatCurrency(0, 'INR')}
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
          <p className="text-xs uppercase tracking-wider text-ink-muted">Highest Expense</p>
          <p className="mt-2 font-heading text-xl font-bold text-ink">
            {report?.highestExpense
              ? formatCurrency(report.highestExpense.amountMinor, report.highestExpense.currency)
              : '—'}
          </p>
          {report?.highestExpense && (
            <p className="truncate text-xs text-ink-muted">{report.highestExpense.title}</p>
          )}
        </div>
      </div>

      {/* Trend Chart */}
      <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
        <h2 className="font-heading text-lg font-bold text-ink">Spending Breakdown Over Period</h2>
        <div className="mt-4 h-64">
          {trendData.length === 0 ? (
            <div className="flex h-full items-center justify-center text-sm text-ink-muted">
              No matching expenses for the selected report filters.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="amount" fill="#065F46" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Category & Payment Summary */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
          <h2 className="font-heading text-lg font-bold text-ink">Category Breakdown</h2>
          <div className="mt-3 divide-y divide-gray-100 text-sm">
            {(report?.categoryBreakdown ?? []).map((c) => (
              <div key={`${c.category}_${c.currency}`} className="flex justify-between py-2.5">
                <span>
                  {c.category} ({c.count})
                </span>
                <span className="font-semibold">
                  {formatCurrency(c.totalMinor, c.currency)} ({c.percentage}%)
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-emerald-900/10 bg-surface p-5 shadow-sm">
          <h2 className="font-heading text-lg font-bold text-ink">Payment Breakdown</h2>
          <div className="mt-3 divide-y divide-gray-100 text-sm">
            {(report?.paymentBreakdown ?? []).map((p) => (
              <div key={`${p.paymentMethod}_${p.currency}`} className="flex justify-between py-2.5">
                <span>
                  {PAYMENT_METHOD_LABELS[p.paymentMethod]} ({p.count})
                </span>
                <span className="font-semibold">
                  {formatCurrency(p.totalMinor, p.currency)} ({p.percentage}%)
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Matching Expenses Table */}
      <div className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-surface shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-heading text-lg font-bold text-ink">Matching Expense Records</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-ink-muted">
              <tr>
                <th className="px-4 py-3">Title</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Wallet</th>
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {(report?.expenses.items ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="px-4 py-3 font-medium text-ink">{e.title}</td>
                  <td className="px-4 py-3 text-ink-muted">{e.category}</td>
                  <td className="px-4 py-3 text-ink-muted">{e.walletName ?? 'Wallet'}</td>
                  <td className="px-4 py-3 text-ink-muted">
                    {new Date(e.transactionDate).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right font-heading font-bold text-ink">
                    {formatCurrency(e.amountMinor, e.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {report && report.expenses.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-gray-200 px-4 py-3 text-xs">
            <span>
              Page {report.expenses.pagination.page} of {report.expenses.pagination.totalPages}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border px-3 py-1 disabled:opacity-50"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={page >= report.expenses.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border px-3 py-1 disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
