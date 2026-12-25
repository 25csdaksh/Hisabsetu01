import { useEffect, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { registerModalBackHandler } from '@/utils/backButtonHandler';
import { fromMinorUnits, toMinorUnits } from '@hisabsetu/calculations';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '@hisabsetu/constants';
import type { ExpenseDTO, WalletDTO } from '@hisabsetu/shared';
import { financeApi } from '@/services/financeApi';

interface ExpenseFormModalProps {
  wallets: WalletDTO[];
  initialExpense?: ExpenseDTO | null;
  onClose: () => void;
}

export function ExpenseFormModal({ wallets, initialExpense, onClose }: ExpenseFormModalProps) {
  const queryClient = useQueryClient();
  const activeWallets = wallets.filter((w) => !w.isArchived && w.isActive);
  const defaultWallet = activeWallets.find((w) => w.isDefault) ?? activeWallets[0];

  const [title, setTitle] = useState(initialExpense?.title ?? '');
  const [amountMajor, setAmountMajor] = useState(
    initialExpense ? String(fromMinorUnits(initialExpense.amountMinor, initialExpense.currency)) : ''
  );
  const [walletId, setWalletId] = useState(initialExpense?.walletId ?? defaultWallet?.id ?? '');
  const [category, setCategory] = useState(
    initialExpense?.category ?? DEFAULT_EXPENSE_CATEGORIES[0].name
  );
  const [subcategory, setSubcategory] = useState(initialExpense?.subcategory ?? '');
  const [transactionDate, setTransactionDate] = useState(
    initialExpense
      ? initialExpense.transactionDate.slice(0, 10)
      : new Date().toISOString().slice(0, 10)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initialExpense?.paymentMethod ?? 'upi'
  );
  const [description, setDescription] = useState(initialExpense?.description ?? '');
  const [notes, setNotes] = useState(initialExpense?.notes ?? '');
  const [tagsInput, setTagsInput] = useState(initialExpense?.tags.join(', ') ?? '');
  const [transactionTime, setTransactionTime] = useState(initialExpense?.transactionTime ?? '');
  const [location, setLocation] = useState(initialExpense?.location ?? '');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    return registerModalBackHandler(onClose);
  }, [onClose]);

  const mutation = useMutation({
    mutationFn: async () => {
      const numericAmount = Number(amountMajor);
      if (!title.trim()) throw new Error('Expense title is required');
      if (!walletId) throw new Error('Please select a wallet');
      if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
        throw new Error('Amount must be greater than zero');
      }

      const selectedWallet = wallets.find((w) => w.id === walletId);
      const amountMinor = toMinorUnits(numericAmount, selectedWallet?.currency ?? 'INR');
      const tags = tagsInput
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      if (initialExpense) {
        return financeApi.updateExpense(initialExpense.id, {
          walletId,
          title: title.trim(),
          amountMinor,
          category,
          subcategory: subcategory.trim() || undefined,
          transactionDate,
          transactionTime: transactionTime.trim() || undefined,
          paymentMethod,
          description: description.trim() || undefined,
          notes: notes.trim() || undefined,
          tags,
          location: location.trim() || undefined,
        });
      }

      return financeApi.createExpense({
        walletId,
        title: title.trim(),
        amountMinor,
        category,
        subcategory: subcategory.trim() || undefined,
        transactionDate,
        transactionTime: transactionTime.trim() || undefined,
        paymentMethod,
        description: description.trim() || undefined,
        notes: notes.trim() || undefined,
        tags,
        location: location.trim() || undefined,
        idempotencyKey: `web_exp_${crypto.randomUUID()}`,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['expenses'] }),
        queryClient.invalidateQueries({ queryKey: ['wallets'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save expense');
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={initialExpense ? 'Edit Expense' : 'Add Expense'}
        className="hs-sheet-enter hs-safe-bottom max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-border bg-surface p-5 shadow-xl sm:rounded-2xl sm:p-6"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl font-bold text-ink">
            {initialExpense ? 'Edit Expense' : 'Add Expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            setErrorMsg(null);
            mutation.mutate();
          }}
          className="mt-4 space-y-4"
        >
          {errorMsg && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {errorMsg}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-ink">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Grocery Shopping"
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Amount</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                placeholder="0.00"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink">Date</label>
              <input
                type="date"
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                required
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Wallet</label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                required
              >
                <option value="" disabled>
                  Select wallet
                </option>
                {activeWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.currency})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink">Payment Method</label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
              >
                {PAYMENT_METHODS.map((pm) => (
                  <option key={pm} value={pm}>
                    {PAYMENT_METHOD_LABELS[pm]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
              >
                {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink">Subcategory (optional)</label>
              <input
                type="text"
                value={subcategory}
                onChange={(e) => setSubcategory(e.target.value)}
                placeholder="e.g., Vegetables"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink">
              Summary / Description (optional)
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short summary"
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Time (optional)</label>
              <input
                type="time"
                value={transactionTime}
                onChange={(e) => setTransactionTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink">Location (optional)</label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="e.g., Ahmedabad"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Notes (optional)</label>
              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink">Tags (comma separated)</label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="home, weekly"
                className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={mutation.isPending}
              className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-60"
            >
              {mutation.isPending
                ? 'Saving...'
                : initialExpense
                  ? 'Update Expense'
                  : 'Save Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
