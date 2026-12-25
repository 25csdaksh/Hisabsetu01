import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, Eye, Plus, Search, Trash2 } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { formatCurrency } from '@hisabsetu/calculations';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  getCategoryColor,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
} from '@hisabsetu/constants';
import type { ExpenseDTO } from '@hisabsetu/shared';
import { ExpenseDetailsModal } from '@/components/finance/ExpenseDetailsModal';
import { ExpenseFormModal } from '@/components/finance/ExpenseFormModal';
import { AlertBanner, ConfirmDialog } from '@/components/ui';
import { dashboardApi } from '@/services/dashboardApi';
import { financeApi } from '@/services/financeApi';

export function ExpensesPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState(searchParams.get('category') ?? '');
  const [walletId, setWalletId] = useState(searchParams.get('walletId') ?? '');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [sortBy, setSortBy] = useState<'transactionDate' | 'amountMinor'>('transactionDate');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseDTO | null>(null);
  const [viewingExpense, setViewingExpense] = useState<ExpenseDTO | null>(null);
  const [expenseToDelete, setExpenseToDelete] = useState<ExpenseDTO | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived: false }],
    queryFn: () => financeApi.listWallets({ includeArchived: false }),
  });

  const groupActivityQuery = useQuery({
    queryKey: ['dashboard', 'group-activity'],
    queryFn: () => dashboardApi.getGroupActivity(),
  });

  const expensesQuery = useQuery({
    queryKey: [
      'expenses',
      { page, search: debouncedSearch, category, walletId, paymentMethod, sortBy, sortOrder },
    ],
    queryFn: ({ signal }) =>
      financeApi.listExpenses(
        {
          page,
          limit: 15,
          search: debouncedSearch || undefined,
          category: category || undefined,
          walletId: walletId || undefined,
          paymentMethod: paymentMethod || undefined,
          sortBy,
          sortOrder,
        },
        signal
      ),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => financeApi.deleteExpense(id),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['wallets'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
        queryClient.invalidateQueries({ queryKey: ['reports'] }),
      ]);
    },
  });

  const wallets = walletsQuery.data?.wallets ?? [];
  const items = expensesQuery.data?.items ?? [];
  const pagination = expensesQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Expenses</h1>
          <p className="text-sm text-ink-muted">
            Record, search, filter, and manage your personal expenses.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingExpense(null);
            setShowModal(true);
          }}
          disabled={wallets.length === 0}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Expense
        </button>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search expenses..."
            className="w-full rounded-xl border border-border py-2 pl-9 pr-3 text-sm outline-none focus:border-primary"
          />
        </div>

        <select
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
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
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">All Wallets</option>
          {wallets.map((w) => (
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
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="">All Payment Methods</option>
          {PAYMENT_METHODS.map((pm) => (
            <option key={pm} value={pm}>
              {PAYMENT_METHOD_LABELS[pm]}
            </option>
          ))}
        </select>

        <select
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [sb, so] = e.target.value.split(':') as [
              'transactionDate' | 'amountMinor',
              'asc' | 'desc',
            ];
            setSortBy(sb);
            setSortOrder(so);
            setPage(1);
          }}
          className="rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
        >
          <option value="transactionDate:desc">Newest First</option>
          <option value="transactionDate:asc">Oldest First</option>
          <option value="amountMinor:desc">Highest Amount</option>
          <option value="amountMinor:asc">Lowest Amount</option>
        </select>
      </div>

      {/* Expense List */}
      {expensesQuery.isError && (
        <AlertBanner
          tone="error"
          message={
            expensesQuery.error instanceof Error
              ? expensesQuery.error.message
              : 'Unable to load expenses. Please check your connection and try again.'
          }
        />
      )}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        {expensesQuery.isLoading ? (
          <div className="space-y-2 p-4 sm:p-6">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-surface-muted" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-8 text-center sm:p-10">
            <p className="font-heading text-lg font-semibold text-ink">No expenses found</p>
            <p className="mt-1 text-sm text-ink-muted">
              {wallets.length === 0
                ? 'Create a wallet first to record expenses.'
                : 'Add your first expense or adjust your filters.'}
            </p>
          </div>
        ) : (
          <>
            {/* Mobile Card List */}
            <div className="divide-y divide-border md:hidden">
              {items.map((exp) => (
                <div
                  key={exp.id}
                  className="flex items-start justify-between gap-3 p-4 transition-colors hover:bg-surface-muted/50"
                >
                  <button
                    type="button"
                    onClick={() => setViewingExpense(exp)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: getCategoryColor(exp.category) }}
                      />
                      <p className="truncate font-semibold text-ink">{exp.title}</p>
                    </div>
                    <p className="mt-1 truncate text-xs text-ink-muted">
                      {exp.category} • {exp.walletName ?? 'Wallet'} •{' '}
                      {new Date(exp.transactionDate).toLocaleDateString()}
                    </p>
                  </button>

                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <span className="font-heading text-sm font-bold text-ink tabular-nums">
                      {formatCurrency(exp.amountMinor, exp.currency)}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setViewingExpense(exp)}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                        aria-label="View expense details"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpense(exp);
                          setShowModal(true);
                        }}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-ink-muted hover:bg-surface-muted hover:text-ink"
                        aria-label="Edit expense"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setExpenseToDelete(exp)}
                        className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        aria-label="Delete expense"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-surface-muted/70 text-xs uppercase text-ink-muted">
                <tr>
                  <th className="px-4 py-3">Title</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Wallet</th>
                  <th className="px-4 py-3">Method</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {items.map((exp) => (
                  <tr key={exp.id} className="hover:bg-surface-muted/60">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-ink">{exp.title}</p>
                      {(exp.description || exp.notes) && (
                        <p className="max-w-xs truncate text-xs text-ink-muted">
                          {exp.description || exp.notes}
                        </p>
                      )}
                      {exp.tags && exp.tags.length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {exp.tags.slice(0, 3).map((tag) => (
                            <span
                              key={tag}
                              className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted"
                            >
                              #{tag}
                            </span>
                          ))}
                          {exp.tags.length > 3 && (
                            <span className="text-[10px] text-ink-muted">
                              +{exp.tags.length - 3}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
                        style={{ backgroundColor: getCategoryColor(exp.category) }}
                      >
                        {exp.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-ink-muted">{exp.walletName ?? 'Wallet'}</td>
                    <td className="px-4 py-3 text-ink-muted">
                      {PAYMENT_METHOD_LABELS[exp.paymentMethod]}
                    </td>
                    <td className="px-4 py-3 text-ink-muted">
                      {new Date(exp.transactionDate).toLocaleDateString()}
                      {exp.transactionTime ? ` • ${exp.transactionTime}` : ''}
                    </td>
                    <td className="px-4 py-3 text-right font-heading font-bold text-ink tabular-nums">
                      {formatCurrency(exp.amountMinor, exp.currency)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1">
                        <button
                          type="button"
                          onClick={() => setViewingExpense(exp)}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
                          aria-label="View expense details"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingExpense(exp);
                            setShowModal(true);
                          }}
                          className="rounded-lg p-1.5 text-ink-muted hover:bg-surface-muted hover:text-ink"
                          aria-label="Edit expense"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setExpenseToDelete(exp)}
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                          aria-label="Delete expense"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-border px-4 py-3 text-sm">
            <span className="text-ink-muted">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-border px-3 py-1 text-xs font-semibold disabled:opacity-50"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-border px-3 py-1 text-xs font-semibold disabled:opacity-50"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Group Expenses & Settlements */}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="font-heading text-lg font-bold text-ink">
              Group Expenses &amp; Settlements
            </h2>
            <p className="text-xs text-ink-muted">
              Your shared group expense shares and completed settlements you paid (shown separately
              from personal wallet expenses).
            </p>
          </div>
          <Link to="/groups" className="text-xs font-semibold text-primary hover:underline">
            View Groups →
          </Link>
        </div>

        {groupActivityQuery.isLoading ? (
          <div className="space-y-2 p-5">
            {[1, 2].map((i) => (
              <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-muted" />
            ))}
          </div>
        ) : (groupActivityQuery.data?.items ?? []).length === 0 ? (
          <p className="p-6 text-center text-sm text-ink-muted">
            No group expense shares or settlements yet.
          </p>
        ) : (
          <div className="divide-y divide-border/60">
            {(groupActivityQuery.data?.items ?? []).map((item) => {
              const isShare = item.kind === 'group_expense_share';
              const targetUrl = isShare
                ? `/groups/${item.groupId}/expenses`
                : `/groups/${item.groupId}`;
              return (
                <Link
                  key={`${item.kind}_${item.id}`}
                  to={targetUrl}
                  className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-surface-muted/60"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-semibold text-ink">{item.title}</p>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          isShare
                            ? 'bg-primary-light text-primary'
                            : 'bg-success/15 text-success'
                        }`}
                      >
                        {isShare ? 'Group Share' : 'Settlement Paid'}
                      </span>
                      {!isShare && item.paymentMethod === 'upi' && (
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-ink-muted">
                          UPI
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {item.groupName} • {item.category} •{' '}
                      {new Date(item.date).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-heading text-sm font-bold text-ink tabular-nums">
                      {formatCurrency(item.amountMinor, item.currency)}
                    </p>
                    {isShare && item.totalGroupAmountMinor && (
                      <p className="text-[10px] text-ink-muted tabular-nums">
                        of {formatCurrency(item.totalGroupAmountMinor, item.currency)}
                      </p>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {showModal && (
        <ExpenseFormModal
          wallets={wallets}
          initialExpense={editingExpense}
          onClose={() => {
            setShowModal(false);
            setEditingExpense(null);
          }}
        />
      )}

      {viewingExpense && (
        <ExpenseDetailsModal
          expense={viewingExpense}
          onClose={() => setViewingExpense(null)}
          onEdit={() => {
            setEditingExpense(viewingExpense);
            setViewingExpense(null);
            setShowModal(true);
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(expenseToDelete)}
        title="Delete Expense"
        description={
          expenseToDelete
            ? `Delete "${expenseToDelete.title}"? Your wallet balance will be restored.`
            : ''
        }
        confirmLabel={deleteMutation.isPending ? 'Deleting…' : 'Delete'}
        onCancel={() => setExpenseToDelete(null)}
        onConfirm={() => {
          if (expenseToDelete) {
            deleteMutation.mutate(expenseToDelete.id);
            setExpenseToDelete(null);
          }
        }}
      />
    </div>
  );
}
