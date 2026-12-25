import { useEffect } from 'react';
import { X } from 'lucide-react';
import { formatCurrency } from '@hisabsetu/calculations';
import { PAYMENT_METHOD_LABELS, getCategoryColor } from '@hisabsetu/constants';
import type { ExpenseDTO } from '@hisabsetu/shared';
import { registerModalBackHandler } from '@/utils/backButtonHandler';

export function ExpenseDetailsModal({
  expense,
  onClose,
  onEdit,
}: {
  expense: ExpenseDTO;
  onClose: () => void;
  onEdit: () => void;
}) {
  const catColor = getCategoryColor(expense.category);

  useEffect(() => {
    return registerModalBackHandler(onClose);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={expense.title}
        className="hs-sheet-enter hs-safe-bottom max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold text-white"
              style={{ backgroundColor: catColor }}
            >
              {expense.category}
              {expense.subcategory ? ` • ${expense.subcategory}` : ''}
            </span>
            <h2 className="mt-2 font-heading text-xl font-bold text-ink">{expense.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
            aria-label="Close details"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-border bg-background/60 p-4">
          <p className="text-xs font-medium uppercase text-ink-muted">Amount</p>
          <p className="mt-1 font-heading text-3xl font-bold text-ink tabular-nums">
            {formatCurrency(expense.amountMinor, expense.currency)}
          </p>
        </div>

        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl border border-border p-3">
            <dt className="text-[11px] font-semibold uppercase text-ink-muted">Wallet</dt>
            <dd className="mt-0.5 font-medium text-ink">{expense.walletName ?? 'Wallet'}</dd>
          </div>
          <div className="rounded-xl border border-border p-3">
            <dt className="text-[11px] font-semibold uppercase text-ink-muted">Payment Method</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {PAYMENT_METHOD_LABELS[expense.paymentMethod]}
            </dd>
          </div>
          <div className="rounded-xl border border-border p-3">
            <dt className="text-[11px] font-semibold uppercase text-ink-muted">Date &amp; Time</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {new Date(expense.transactionDate).toLocaleDateString()}
              {expense.transactionTime ? ` • ${expense.transactionTime}` : ''}
            </dd>
          </div>
          <div className="rounded-xl border border-border p-3">
            <dt className="text-[11px] font-semibold uppercase text-ink-muted">Location</dt>
            <dd className="mt-0.5 font-medium text-ink">{expense.location || '—'}</dd>
          </div>
        </dl>

        <div className="mt-4 space-y-3 text-sm">
          <div className="rounded-xl border border-border p-3.5">
            <p className="text-[11px] font-semibold uppercase text-ink-muted">
              Summary / Description
            </p>
            <p className="mt-1 whitespace-pre-wrap text-ink">
              {expense.description || 'No summary provided.'}
            </p>
          </div>

          <div className="rounded-xl border border-border p-3.5">
            <p className="text-[11px] font-semibold uppercase text-ink-muted">Notes</p>
            <p className="mt-1 whitespace-pre-wrap text-ink">
              {expense.notes || 'No notes added.'}
            </p>
          </div>

          <div className="rounded-xl border border-border p-3.5">
            <p className="text-[11px] font-semibold uppercase text-ink-muted">Tags</p>
            {expense.tags && expense.tags.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {expense.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-ink-muted">No tags added.</p>
            )}
          </div>

          {((expense.attachmentIds?.length ?? 0) > 0 || (expense.attachments?.length ?? 0) > 0) && (
            <div className="rounded-xl border border-border p-3.5">
              <p className="text-[11px] font-semibold uppercase text-ink-muted">
                Receipts &amp; Attachments
              </p>
              <p className="mt-1 text-xs text-ink">
                {expense.attachments?.length ?? expense.attachmentIds.length} attachment(s) linked
                to this expense.
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
          >
            Close
          </button>
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
          >
            Edit Expense
          </button>
        </div>
      </div>
    </div>
  );
}
