import { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { calculateGroupSplits, formatCurrency, toMinorUnits } from '@hisabsetu/calculations';
import {
  ACTIVE_SPLIT_METHODS,
  DEFAULT_EXPENSE_CATEGORIES,
  SPLIT_METHOD_LABELS,
  type ActiveSplitMethod,
  type CurrencyCode,
} from '@hisabsetu/constants';
import type { GroupMemberDTO } from '@hisabsetu/shared';
import { groupApi } from '@/services/groupApi';

export function AddGroupExpenseModal({
  groupId,
  currency,
  members,
  currentUserId,
  onClose,
}: {
  groupId: string;
  currency: CurrencyCode;
  members: GroupMemberDTO[];
  currentUserId: string;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const defaultPayerId = currentUserId || members[0]?.userId || '';

  const [title, setTitle] = useState('');
  const [amountMajor, setAmountMajor] = useState('');
  const [payerIds, setPayerIds] = useState<string[]>(defaultPayerId ? [defaultPayerId] : []);
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0].name);
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [splitMethod, setSplitMethod] = useState<ActiveSplitMethod>('equal');
  const [selectedIds, setSelectedIds] = useState<string[]>(members.map((m) => m.userId));
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const amountMinor = useMemo(() => {
    const n = Number(amountMajor);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return toMinorUnits(n, currency);
  }, [amountMajor, currency]);

  const payersSummary = useMemo(() => {
    const entries = payerIds.map((uid) => {
      const rawStr = payerAmounts[uid];
      // Convenience for single payer: if user hasn't typed a custom contribution yet, mirror total amount
      const effectiveStr =
        rawStr !== undefined ? rawStr : payerIds.length === 1 && amountMajor ? amountMajor : '';
      const rawNum = Number(effectiveStr);
      const paidMinor =
        Number.isFinite(rawNum) && rawNum > 0 ? toMinorUnits(rawNum, currency) : 0;
      return { userId: uid, paidMinor, effectiveStr };
    });
    const totalPaidMinor = entries.reduce((acc, e) => acc + e.paidMinor, 0);
    const hasInvalidPayer = entries.length === 0 || entries.some((e) => e.paidMinor <= 0);
    return { entries, totalPaidMinor, hasInvalidPayer };
  }, [payerIds, payerAmounts, amountMajor, currency]);

  const payersValid =
    amountMinor > 0 &&
    !payersSummary.hasInvalidPayer &&
    payersSummary.totalPaidMinor === amountMinor;

  const splitPreview = useMemo(() => {
    if (amountMinor <= 0 || selectedIds.length === 0) {
      return { splits: null, error: null as string | null };
    }
    try {
      const participants = selectedIds.map((uid) => {
        const raw = Number(customValues[uid] ?? 0);
        if (splitMethod === 'exact') {
          return { userId: uid, exactMinor: toMinorUnits(Number.isFinite(raw) ? raw : 0, currency) };
        }
        if (splitMethod === 'percentage') {
          return { userId: uid, percentage: Number.isFinite(raw) ? raw : 0 };
        }
        return { userId: uid };
      });
      const splits = calculateGroupSplits(amountMinor, splitMethod, participants);
      return { splits, error: null };
    } catch (err) {
      return { splits: null, error: err instanceof Error ? err.message : 'Invalid split' };
    }
  }, [amountMinor, selectedIds, splitMethod, customValues, currency]);

  const mutation = useMutation({
    mutationFn: async () => {
      if (!title.trim()) throw new Error('Description is required');
      if (amountMinor <= 0) throw new Error('Amount must be positive');
      if (payersSummary.entries.length === 0) throw new Error('Select at least one payer');
      if (payersSummary.hasInvalidPayer) {
        throw new Error('Every selected payer must have a positive amount');
      }
      if (payersSummary.totalPaidMinor !== amountMinor) {
        throw new Error('Total paid by payers must equal the total expense amount');
      }
      if (selectedIds.length === 0) throw new Error('Select at least one participant');
      if (!splitPreview.splits) throw new Error(splitPreview.error ?? 'Invalid split configuration');

      const participants = selectedIds.map((uid) => {
        const raw = Number(customValues[uid] ?? 0);
        if (splitMethod === 'exact') return { userId: uid, exactMinor: toMinorUnits(raw, currency) };
        if (splitMethod === 'percentage') return { userId: uid, percentage: raw };
        return { userId: uid };
      });

      return groupApi.createExpense(groupId, {
        title: title.trim(),
        totalAmountMinor: amountMinor,
        paidByUserId: payersSummary.entries[0].userId,
        payers: payersSummary.entries.map((e) => ({
          userId: e.userId,
          paidMinor: e.paidMinor,
        })),
        category,
        expenseDate,
        splitMethod,
        participants,
        notes: notes.trim() || undefined,
        idempotencyKey: `grp_exp_${crypto.randomUUID()}`,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
      ]);
      onClose();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to create expense'),
  });

  const togglePayer = (uid: string) => {
    setPayerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const toggleParticipant = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const payerDiff = amountMinor - payersSummary.totalPaidMinor;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl font-bold text-ink">Add Group Expense</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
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
            <label className="block text-sm font-medium text-ink">Description</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Dinner at restaurant"
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
              required
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Total Amount ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={amountMajor}
                onChange={(e) => setAmountMajor(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm outline-none focus:border-primary"
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink">Date</label>
              <input
                type="date"
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
                required
              />
            </div>
          </div>

          {/* Multiple Payers Section */}
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Paid By (Select One or Multiple Payers)
              </p>
              <span className="text-xs font-semibold text-ink tabular-nums">
                Total Paid: {formatCurrency(payersSummary.totalPaidMinor, currency)}
              </span>
            </div>

            <div className="mt-2.5 space-y-2">
              {members.map((m) => {
                const isSelected = payerIds.includes(m.userId);
                const entry = payersSummary.entries.find((e) => e.userId === m.userId);
                return (
                  <div key={m.userId} className="flex items-center justify-between gap-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => togglePayer(m.userId)}
                        className="rounded border-border text-primary"
                      />
                      <span className="font-medium text-ink">{m.fullName}</span>
                    </label>

                    {isSelected ? (
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        placeholder={currency}
                        aria-label={`Amount paid by ${m.fullName}`}
                        value={entry?.effectiveStr ?? ''}
                        onChange={(e) =>
                          setPayerAmounts((prev) => ({ ...prev, [m.userId]: e.target.value }))
                        }
                        className="w-28 rounded-lg border border-border bg-surface px-2.5 py-1 text-right text-xs tabular-nums"
                      />
                    ) : (
                      <span className="w-28 text-right text-xs text-ink-muted">—</span>
                    )}
                  </div>
                );
              })}
            </div>

            {amountMinor > 0 && (
              <p
                className={`mt-2 text-xs font-semibold tabular-nums ${
                  payerIds.length === 0 || payersSummary.hasInvalidPayer
                    ? 'text-red-600'
                    : payerDiff === 0
                      ? 'text-success'
                      : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {payerIds.length === 0
                  ? 'Select at least one payer.'
                  : payersSummary.hasInvalidPayer
                    ? 'Enter a positive amount for every selected payer.'
                    : payerDiff === 0
                      ? `Matched! Paid total equals ${formatCurrency(amountMinor, currency)}`
                      : payerDiff > 0
                        ? `Remaining to assign to payers: ${formatCurrency(payerDiff, currency)}`
                        : `Paid total exceeds expense by ${formatCurrency(Math.abs(payerDiff), currency)}`}
              </p>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-sm font-medium text-ink">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                {DEFAULT_EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.key} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink">Split Method</label>
              <select
                value={splitMethod}
                onChange={(e) => setSplitMethod(e.target.value as ActiveSplitMethod)}
                className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
              >
                {ACTIVE_SPLIT_METHODS.map((sm) => (
                  <option key={sm} value={sm}>
                    {SPLIT_METHOD_LABELS[sm]}
                  </option>
                ))}
              </select>
              {splitMethod === 'exact' && (
                <p className="mt-1 text-[11px] text-ink-muted">
                  Enter a custom amount for each selected participant. Total must match the expense amount.
                </p>
              )}
            </div>
          </div>

          {/* Independent Participants Section */}
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                  Who Participated?
                </p>
                <p className="text-[11px] text-ink-muted">
                  {selectedIds.length} of {members.length} members selected
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(members.map((m) => m.userId))}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-muted hover:text-ink"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="mt-2.5 space-y-2">
              {members.map((m) => {
                const checked = selectedIds.includes(m.userId);
                const allocated = splitPreview.splits?.find((s) => s.userId === m.userId);
                return (
                  <div key={m.userId} className="flex items-center justify-between gap-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleParticipant(m.userId)}
                        className="rounded border-border text-primary"
                      />
                      <span className="font-medium text-ink">{m.fullName}</span>
                    </label>

                    <div className="flex items-center gap-2">
                      {checked && splitMethod !== 'equal' && (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder={splitMethod === 'percentage' ? '%' : currency}
                          aria-label={`Split value for ${m.fullName}`}
                          value={customValues[m.userId] ?? ''}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [m.userId]: e.target.value }))
                          }
                          className="w-24 rounded-lg border border-border bg-surface px-2 py-1 text-right text-xs"
                        />
                      )}
                      <span className="w-24 text-right font-heading text-xs font-bold text-primary tabular-nums">
                        {checked && allocated
                          ? formatCurrency(allocated.shareMinor, currency)
                          : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedIds.length === 0 && (
              <p className="mt-2 text-xs font-semibold text-red-600">
                Select at least one participant.
              </p>
            )}

            {splitMethod === 'exact' && amountMinor > 0 && selectedIds.length > 0 && (() => {
              const allocatedSum = selectedIds.reduce((acc, uid) => {
                const raw = Number(customValues[uid] ?? 0);
                return acc + (Number.isFinite(raw) && raw > 0 ? toMinorUnits(raw, currency) : 0);
              }, 0);
              const remaining = amountMinor - allocatedSum;
              return (
                <p
                  className={`mt-2 text-xs font-semibold tabular-nums ${
                    remaining === 0 ? 'text-success' : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {remaining === 0
                    ? `Matched! Remaining: ${formatCurrency(0, currency)}`
                    : remaining > 0
                      ? `Remaining to assign: ${formatCurrency(remaining, currency)}`
                      : `Exceeded by: ${formatCurrency(Math.abs(remaining), currency)}`}
                </p>
              );
            })()}

            {splitPreview.error && (
              <p className="mt-2 text-xs text-red-600">{splitPreview.error}</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-ink">Notes (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                mutation.isPending ||
                !payersValid ||
                selectedIds.length === 0 ||
                Boolean(splitPreview.error) ||
                !splitPreview.splits
              }
              className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
            >
              {mutation.isPending ? 'Saving...' : 'Save Group Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
