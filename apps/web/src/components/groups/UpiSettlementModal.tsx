import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, X } from 'lucide-react';
import { formatCurrency } from '@hisabsetu/calculations';
import type { CurrencyCode } from '@hisabsetu/constants';
import type { SuggestedSettlementDTO } from '@hisabsetu/shared';
import { financeApi } from '@/services/financeApi';
import { groupApi } from '@/services/groupApi';

type WalletChoice = 'unselected' | 'none' | string;

export function UpiSettlementModal({
  groupId,
  groupName,
  currency,
  target,
  onClose,
}: {
  groupId: string;
  groupName: string;
  currency: CurrencyCode;
  target: SuggestedSettlementDTO;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  // Never preselect a wallet — user must explicitly choose a wallet OR "Do not select a wallet"
  const [walletChoice, setWalletChoice] = useState<WalletChoice>('unselected');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [initiated, setInitiated] = useState<{
    settlementId: string;
    upiUri: string;
    recipientName: string;
    recipientUpiId: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived: false }],
    queryFn: () => financeApi.listWallets({ includeArchived: false }),
  });

  const wallets = (walletsQuery.data?.wallets ?? []).filter((w) => !w.isArchived);

  const initiateMutation = useMutation({
    mutationFn: () => {
      if (walletChoice === 'unselected') {
        throw new Error('Please choose a wallet or select "Do not select a wallet".');
      }
      return groupApi.initiateUpiSettlement(groupId, {
        toUserId: target.toUserId,
        amountMinor: target.amountMinor,
        walletId: walletChoice === 'none' ? null : walletChoice,
        idempotencyKey: `upi_${groupId}_${target.toUserId}_${crypto.randomUUID()}`,
      });
    },
    onSuccess: (res) => {
      setErrorMsg(null);
      setInitiated({
        settlementId: res.settlement.id,
        upiUri: res.upiUri,
        recipientName: res.recipientName,
        recipientUpiId: res.recipientUpiId,
      });
      // Attempt to open device UPI app safely without claiming payment succeeded
      try {
        window.location.href = res.upiUri;
      } catch {
        // Fallback link and copy button remain visible below
      }
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to initiate UPI payment'),
  });

  const confirmMutation = useMutation({
    mutationFn: (outcome: 'paid' | 'failed' | 'cancelled') => {
      if (!initiated) throw new Error('No active UPI payment attempt');
      return groupApi.confirmUpiSettlement(groupId, initiated.settlementId, outcome);
    },
    onSuccess: async (_data, outcome) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
        queryClient.invalidateQueries({ queryKey: ['wallets'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      if (outcome === 'paid') {
        onClose();
      } else {
        onClose();
      }
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to update payment status'),
  });

  const handleCopyUpi = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-surface p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-heading text-xl font-bold text-ink">Pay via UPI</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 rounded-xl border border-border bg-background p-4 text-sm">
          <p className="text-xs text-ink-muted">Group: {groupName}</p>
          <p className="mt-1 font-semibold text-ink">
            To: {target.toUserUpiDisplayName || target.toUserName}
          </p>
          <p className="text-xs text-ink-muted">
            UPI ID:{' '}
            <span className="font-mono font-medium text-ink">
              {target.toUserUpiId ?? 'Not set yet'}
            </span>
          </p>
          <p className="mt-2 font-heading text-2xl font-bold text-ink tabular-nums">
            {formatCurrency(target.amountMinor, currency)}
          </p>
        </div>

        {errorMsg && (
          <div className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
            {errorMsg}
          </div>
        )}

        {!target.toUserUpiId ? (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            {target.toUserName} has not added a UPI ID yet. Ask them to add one in Settings → Profile
            before using Pay via UPI.
          </div>
        ) : !initiated ? (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-semibold text-ink">Which wallet would you like to use?</p>
            <div className="space-y-2">
              {wallets.map((w) => {
                const sameCurrency = w.currency === currency;
                const enough = w.currentBalanceMinor >= target.amountMinor;
                const selectable = sameCurrency && enough;
                return (
                  <label
                    key={w.id}
                    className={`flex cursor-pointer items-center justify-between gap-2 rounded-xl border p-3 text-xs transition-colors ${
                      walletChoice === w.id
                        ? 'border-primary bg-primary-light/30'
                        : 'border-border bg-surface hover:bg-surface-muted'
                    } ${!selectable ? 'opacity-60' : ''}`}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="upi-wallet"
                        value={w.id}
                        disabled={!selectable}
                        checked={walletChoice === w.id}
                        onChange={() => setWalletChoice(w.id)}
                        className="text-primary"
                      />
                      <span>
                        <span className="block font-semibold text-ink">
                          {w.name} ({w.currency})
                        </span>
                        {!sameCurrency && (
                          <span className="text-[10px] text-red-600">Currency mismatch</span>
                        )}
                        {sameCurrency && !enough && (
                          <span className="text-[10px] text-red-600">Insufficient balance</span>
                        )}
                      </span>
                    </span>
                    <span className="font-semibold text-ink tabular-nums">
                      {formatCurrency(w.currentBalanceMinor, w.currency)}
                    </span>
                  </label>
                );
              })}

              <label
                className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-xs transition-colors ${
                  walletChoice === 'none'
                    ? 'border-primary bg-primary-light/30'
                    : 'border-border bg-surface hover:bg-surface-muted'
                }`}
              >
                <input
                  type="radio"
                  name="upi-wallet"
                  value="none"
                  checked={walletChoice === 'none'}
                  onChange={() => setWalletChoice('none')}
                  className="text-primary"
                />
                <span className="font-semibold text-ink">Do not select a wallet</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-border px-4 py-2 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={walletChoice === 'unselected' || initiateMutation.isPending}
                onClick={() => {
                  setErrorMsg(null);
                  initiateMutation.mutate();
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {initiateMutation.isPending ? 'Opening...' : 'Open UPI App'}
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="rounded-xl border border-border bg-background/60 p-3 text-xs">
              <p className="font-semibold text-ink">Did you complete the payment?</p>
              <p className="mt-1 text-ink-muted">
                Opening a UPI app does not automatically verify payment. Confirm only after the
                payment succeeds in your UPI app (treated as user-reported confirmation).
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <a
                  href={initiated.upiUri}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  <ExternalLink className="h-3 w-3" />
                  Re-open UPI App
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyUpi(initiated.recipientUpiId)}
                  className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted"
                >
                  <Copy className="h-3 w-3" />
                  {copied ? 'Copied!' : 'Copy UPI ID'}
                </button>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={confirmMutation.isPending}
                onClick={() => confirmMutation.mutate('paid')}
                className="w-full rounded-xl bg-success px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {confirmMutation.isPending ? 'Updating...' : 'Yes, I Completed the Payment'}
              </button>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate('failed')}
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 disabled:opacity-50"
                >
                  Payment Failed
                </button>
                <button
                  type="button"
                  disabled={confirmMutation.isPending}
                  onClick={() => confirmMutation.mutate('cancelled')}
                  className="rounded-xl border border-border px-3 py-2 text-xs font-semibold text-ink disabled:opacity-50"
                >
                  Cancel Attempt
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
