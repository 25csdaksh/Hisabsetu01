import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { X } from 'lucide-react';
import { formatCurrency, toMinorUnits } from '@hisabsetu/calculations';
import type { WalletDTO } from '@hisabsetu/shared';
import { financeApi } from '@/services/financeApi';

export function WalletTransferModal({
  wallets,
  onClose,
}: {
  wallets: WalletDTO[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const activeWallets = wallets.filter((w) => !w.isArchived && w.isActive);

  const [fromWalletId, setFromWalletId] = useState(activeWallets[0]?.id ?? '');
  const [toWalletId, setToWalletId] = useState(activeWallets[1]?.id ?? '');
  const [amountMajor, setAmountMajor] = useState('');
  const [notes, setNotes] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fromWallet = activeWallets.find((w) => w.id === fromWalletId);
  const toWallet = activeWallets.find((w) => w.id === toWalletId);
  const parsedMajor = Number(amountMajor);
  const amountMinorPreview =
    Number.isFinite(parsedMajor) && parsedMajor > 0
      ? toMinorUnits(parsedMajor, fromWallet?.currency ?? 'INR')
      : 0;

  const mutation = useMutation({
    mutationFn: async () => {
      if (!fromWalletId || !toWalletId) throw new Error('Select both source and destination wallets');
      if (fromWalletId === toWalletId) throw new Error('Source and destination wallets must differ');
      if (!Number.isFinite(parsedMajor) || parsedMajor <= 0) {
        throw new Error('Transfer amount must be greater than zero');
      }
      return financeApi.createTransfer({
        fromWalletId,
        toWalletId,
        amountMinor: toMinorUnits(parsedMajor, fromWallet?.currency ?? 'INR'),
        notes: notes.trim() || undefined,
        idempotencyKey: `web_tr_${crypto.randomUUID()}`,
      });
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['wallets'] }),
        queryClient.invalidateQueries({ queryKey: ['wallet-transfers'] }),
        queryClient.invalidateQueries({ queryKey: ['transactions'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      onClose();
    },
    onError: (err) => {
      setErrorMsg(err instanceof Error ? err.message : 'Transfer failed');
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl font-bold text-ink">Wallet Transfer</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted hover:text-ink"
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
            <label className="block text-sm font-medium text-ink">From Wallet</label>
            <select
              value={fromWalletId}
              onChange={(e) => setFromWalletId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            >
              {activeWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatCurrency(w.currentBalanceMinor, w.currency)})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-ink">To Wallet</label>
            <select
              value={toWalletId}
              onChange={(e) => setToWalletId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
            >
              {activeWallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name} ({formatCurrency(w.currentBalanceMinor, w.currency)})
                </option>
              ))}
            </select>
          </div>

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
            <label className="block text-sm font-medium text-ink">Description (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g., ATM withdrawal"
              className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
            />
          </div>

          {fromWallet && toWallet && amountMinorPreview > 0 && (
            <div className="rounded-xl border border-accent-blue/50 bg-primary-light/60 p-3 text-xs text-primary">
              <p className="font-semibold">Transfer Summary (not counted as an expense)</p>
              <p className="mt-1">
                {fromWallet.name}:{' '}
                {formatCurrency(fromWallet.currentBalanceMinor - amountMinorPreview, fromWallet.currency)}
              </p>
              <p>
                {toWallet.name}:{' '}
                {formatCurrency(toWallet.currentBalanceMinor + amountMinorPreview, toWallet.currency)}
              </p>
            </div>
          )}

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
              {mutation.isPending ? 'Transferring...' : 'Confirm Transfer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
