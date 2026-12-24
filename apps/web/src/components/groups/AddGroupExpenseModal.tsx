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

function getPayerFieldError(rawValue: string, showZeroError: boolean): string | null {
  const trimmed = rawValue.trim();
  if (trimmed === '') return 'Enter amount';
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return 'Enter amount';
  if (num < 0) return 'Enter a positive amount';
  if (num === 0) return showZeroError ? 'Enter a positive amount' : null;
  return null;
}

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
  const [category, setCategory] = useState<string>(DEFAULT_EXPENSE_CATEGORIES[0].name);
  const [expenseDate, setExpenseDate] = useState(new Date().toISOString().slice(0, 10));
  const [splitMethod, setSplitMethod] = useState<ActiveSplitMethod>('equal');

  // Split Between: selectable participants
  const [selectedIds, setSelectedIds] = useState<string[]>(members.map((m) => m.userId));
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  // Paid By: multiple payers
  const [selectedPayerIds, setSelectedPayerIds] = useState<string[]>(
    defaultPayerId ? [defaultPayerId] : []
  );
  const [payerAmounts, setPayerAmounts] = useState<Record<string, string>>({});
  const [touchedPayers, setTouchedPayers] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);

  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const amountMinor = useMemo(() => {
    const n = Number(amountMajor);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return toMinorUnits(n, currency);
  }, [amountMajor, currency]);

  const payerValidation = useMemo(() => {
    const fieldErrors: Record<string, string | null> = {};
    if (selectedPayerIds.length === 0) {
      return {
        payers: [] as Array<{ userId: string; amountMinor: number }>,
        fieldErrors,
        totalPaidMinor: 0,
        remainingMinor: amountMinor,
        totalError: 'Select at least one payer',
      };
    }

    const payers: Array<{ userId: string; amountMinor: number }> = [];
    let totalPaidMinor = 0;
    let hasFieldError = false;

    for (const uid of selectedPayerIds) {
      const rawStr = payerAmounts[uid] ?? '';
      const err = getPayerFieldError(rawStr, submitted || Boolean(touchedPayers[uid]));
      fieldErrors[uid] = err;
      const num = Number(rawStr.trim());
      if (rawStr.trim() === '' || !Number.isFinite(num) || num <= 0) {
        hasFieldError = true;
        continue;
      }
      const amt = toMinorUnits(num, currency);
      payers.push({ userId: uid, amountMinor: amt });
      totalPaidMinor += amt;
    }

    const remainingMinor = amountMinor - totalPaidMinor;
    let totalError: string | null = null;
    if (!hasFieldError && amountMinor > 0 && remainingMinor !== 0) {
      totalError =
        remainingMinor > 0
          ? `Payer total is short by ${formatCurrency(remainingMinor, currency)}`
          : `Payer total exceeds bill by ${formatCurrency(Math.abs(remainingMinor), currency)}`;
    }

    return {
      payers: hasFieldError ? [] : payers,
      fieldErrors,
      totalPaidMinor,
      remainingMinor,
      totalError,
      hasFieldError,
    };
  }, [selectedPayerIds, payerAmounts, amountMinor, currency, submitted, touchedPayers]);

  const splitPreview = useMemo(() => {
    if (amountMinor <= 0 || selectedIds.length === 0) {
      return {
        splits: null,
        error: selectedIds.length === 0 ? 'Select at least one participant' : (null as string | null),
      };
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
      if (payerValidation.hasFieldError || payerValidation.totalError || payerValidation.payers.length === 0) {
        throw new Error(payerValidation.totalError ?? 'Please enter valid payer amounts');
      }
      if (!splitPreview.splits) throw new Error(splitPreview.error ?? 'Invalid split configuration');

      const participants = selectedIds.map((uid) => {
        const raw = Number(customValues[uid] ?? 0);
        if (splitMethod === 'exact') return { userId: uid, exactMinor: toMinorUnits(raw, currency) };
        if (splitMethod === 'percentage') return { userId: uid, percentage: raw };
        return { userId: uid };
      });

      const primaryPayerId = [...payerValidation.payers].sort(
        (a, b) => b.amountMinor - a.amountMinor
      )[0].userId;

      return groupApi.createExpense(groupId, {
        title: title.trim(),
        totalAmountMinor: amountMinor,
        paidByUserId: primaryPayerId,
        payers: payerValidation.payers,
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
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onClose();
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to create expense'),
  });

  const toggleParticipant = (uid: string) => {
    setSelectedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const togglePayer = (uid: string) => {
    setSelectedPayerIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const canSubmit =
    !mutation.isPending &&
    amountMinor > 0 &&
    !payerValidation.hasFieldError &&
    !payerValidation.totalError &&
    payerValidation.payers.length > 0 &&
    !splitPreview.error &&
    Boolean(splitPreview.splits);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl">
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
            setSubmitted(true);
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

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-sm font-medium text-ink">Amount ({currency})</label>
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

          {/* 1. Paid By */}
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Paid By ({selectedPayerIds.length} payer(s))
              </p>
              <span className="text-xs font-semibold text-ink tabular-nums">
                Paid: {formatCurrency(payerValidation.totalPaidMinor, currency)} /{' '}
                {formatCurrency(amountMinor, currency)}
              </span>
            </div>

            <div className="mt-2.5 space-y-2">
              {members.map((m) => {
                const isPayer = selectedPayerIds.includes(m.userId);
                const fieldError = isPayer ? payerValidation.fieldErrors[m.userId] : null;
                return (
                  <div key={m.userId} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isPayer}
                          onChange={() => togglePayer(m.userId)}
                          className="rounded border-border text-primary"
                        />
                        <span className="font-medium text-ink">{m.fullName}</span>
                      </label>

                      {isPayer && (
                        <input
                          type="number"
                          step="0.01"
                          placeholder={currency}
                          value={payerAmounts[m.userId] ?? ''}
                          onBlur={() =>
                            setTouchedPayers((prev) => ({ ...prev, [m.userId]: true }))
                          }
                          onChange={(e) =>
                            setPayerAmounts((prev) => ({ ...prev, [m.userId]: e.target.value }))
                          }
                          className="w-28 rounded-lg border border-border bg-surface px-2.5 py-1 text-right text-xs outline-none focus:border-primary"
                        />
                      )}
                    </div>
                    {isPayer && fieldError && (
                      <p className="text-right text-[11px] font-medium text-red-600">
                        {fieldError}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {amountMinor > 0 &&
            payerValidation.remainingMinor === 0 &&
            !payerValidation.hasFieldError &&
            !payerValidation.totalError ? (
              <p className="mt-2 text-xs font-semibold text-success">
                Payer contributions match total bill ({formatCurrency(amountMinor, currency)}).
              </p>
            ) : (
              payerValidation.totalError && (
                <p className="mt-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
                  {payerValidation.totalError}
                </p>
              )
            )}
          </div>

          {/* 2. Split Between (Merged Participant Selection + Split Method + Calculated Shares) */}
          <div className="rounded-xl border border-border bg-background p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                Split Between ({selectedIds.length} of {members.length} selected)
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds(members.map((m) => m.userId))}
                  className="rounded-lg border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface-muted"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="rounded-lg border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:text-ink"
                >
                  Clear Selection
                </button>
              </div>
            </div>

            {/* 1. Participant selection */}
            <div className="mt-2.5 flex flex-wrap gap-2">
              {members.map((m) => {
                const checked = selectedIds.includes(m.userId);
                return (
                  <button
                    key={m.userId}
                    type="button"
                    onClick={() => toggleParticipant(m.userId)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      checked
                        ? 'border-primary bg-primary text-white dark:text-navy-deep'
                        : 'border-border bg-surface text-ink-muted hover:text-ink'
                    }`}
                  >
                    {checked ? '✓ ' : ''}
                    {m.fullName}
                  </button>
                );
              })}
            </div>

            {/* 2. Split method selection */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <label className="text-xs font-semibold text-ink">Split Method</label>
              <select
                value={splitMethod}
                onChange={(e) => setSplitMethod(e.target.value as ActiveSplitMethod)}
                className="rounded-lg border border-border bg-surface px-2.5 py-1 text-xs font-medium"
              >
                {ACTIVE_SPLIT_METHODS.map((sm) => (
                  <option key={sm} value={sm}>
                    {SPLIT_METHOD_LABELS[sm]}
                  </option>
                ))}
              </select>
            </div>
            {splitMethod === 'exact' && (
              <p className="mt-1 text-[11px] text-ink-muted">
                Enter a custom amount for each participant. Total must match the expense amount.
              </p>
            )}

            {/* 3. Calculated participant-wise shares */}
            <div className="mt-2.5 space-y-2">
              {selectedIds.length === 0 ? (
                <p className="text-xs text-ink-muted">Select at least one participant above.</p>
              ) : (
                members
                  .filter((m) => selectedIds.includes(m.userId))
                  .map((m) => {
                    const allocated = splitPreview.splits?.find((s) => s.userId === m.userId);
                    return (
                      <div key={m.userId} className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-medium text-ink">{m.fullName}</span>
                        <div className="flex items-center gap-2">
                          {splitMethod !== 'equal' && (
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              placeholder={splitMethod === 'percentage' ? '%' : currency}
                              value={customValues[m.userId] ?? ''}
                              onChange={(e) =>
                                setCustomValues((prev) => ({
                                  ...prev,
                                  [m.userId]: e.target.value,
                                }))
                              }
                              className="w-24 rounded-lg border border-border bg-surface px-2 py-1 text-right text-xs"
                            />
                          )}
                          <span className="w-24 text-right font-heading text-xs font-bold text-primary tabular-nums">
                            {allocated ? formatCurrency(allocated.shareMinor, currency) : '—'}
                          </span>
                        </div>
                      </div>
                    );
                  })
              )}
            </div>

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
              disabled={!canSubmit}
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
