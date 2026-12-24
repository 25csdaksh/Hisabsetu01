import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ArrowLeftRight, Edit2, Plus, RotateCcw, Star, Trash2, X } from 'lucide-react';
import { formatCurrency, toMinorUnits } from '@hisabsetu/calculations';
import {
  SUPPORTED_CURRENCIES,
  WALLET_TYPES,
  WALLET_TYPE_LABELS,
  type CurrencyCode,
  type WalletType,
} from '@hisabsetu/constants';
import type { WalletDTO } from '@hisabsetu/shared';
import { WalletTransferModal } from '@/components/finance/WalletTransferModal';
import { useAuth } from '@/context/AuthContext';
import { financeApi } from '@/services/financeApi';

export function WalletsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [editingWallet, setEditingWallet] = useState<WalletDTO | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Form state for create/edit wallet
  const [name, setName] = useState('');
  const [type, setType] = useState<WalletType>('cash');
  const [openingMajor, setOpeningMajor] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>(user?.preferredCurrency ?? 'INR');
  const [description, setDescription] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const walletsQuery = useQuery({
    queryKey: ['wallets', { includeArchived }],
    queryFn: () => financeApi.listWallets({ includeArchived }),
  });

  const transfersQuery = useQuery({
    queryKey: ['wallet-transfers'],
    queryFn: () => financeApi.listTransfers({ limit: 10 }),
  });

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['wallets'] }),
      queryClient.invalidateQueries({ queryKey: ['wallet-transfers'] }),
      queryClient.invalidateQueries({ queryKey: ['transactions'] }),
    ]);
  };

  const saveWalletMutation = useMutation({
    mutationFn: async () => {
      if (!name.trim()) throw new Error('Wallet name is required');
      if (editingWallet) {
        return financeApi.updateWallet(editingWallet.id, {
          name: name.trim(),
          type,
          description: description.trim() || null,
        });
      }
      const opening = Number(openingMajor);
      if (!Number.isFinite(opening) || opening < 0) {
        throw new Error('Opening balance cannot be negative');
      }
      return financeApi.createWallet({
        name: name.trim(),
        type,
        openingBalanceMinor: toMinorUnits(opening, currency),
        currency,
        description: description.trim() || undefined,
      });
    },
    onSuccess: async () => {
      await invalidateAll();
      setShowCreateModal(false);
      setEditingWallet(null);
    },
    onError: (err) => setFormError(err instanceof Error ? err.message : 'Failed to save wallet'),
  });

  const actionMutation = useMutation({
    mutationFn: async (action: { type: 'default' | 'archive' | 'restore' | 'delete'; id: string }) => {
      if (action.type === 'default') return financeApi.setDefaultWallet(action.id);
      if (action.type === 'archive') return financeApi.archiveWallet(action.id);
      if (action.type === 'restore') return financeApi.restoreWallet(action.id);
      return financeApi.deleteWallet(action.id);
    },
    onSuccess: invalidateAll,
  });

  const openCreate = () => {
    setEditingWallet(null);
    setName('');
    setType('cash');
    setOpeningMajor('0');
    setCurrency(user?.preferredCurrency ?? 'INR');
    setDescription('');
    setFormError(null);
    setShowCreateModal(true);
  };

  const openEdit = (w: WalletDTO) => {
    setEditingWallet(w);
    setName(w.name);
    setType(w.type);
    setDescription(w.description ?? '');
    setFormError(null);
    setShowCreateModal(true);
  };

  const wallets = walletsQuery.data?.wallets ?? [];
  const totalBalanceMinor = walletsQuery.data?.totalBalanceMinor ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Wallets</h1>
          <p className="text-sm text-ink-muted">
            Manage your cash, bank, and UPI tracking wallets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={wallets.filter((w) => !w.isArchived).length < 2}
            onClick={() => setShowTransferModal(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-primary/30 bg-primary-light px-4 py-2 text-sm font-semibold text-primary hover:bg-primary-light/80 disabled:opacity-50"
          >
            <ArrowLeftRight className="h-4 w-4" />
            Transfer Funds
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" />
            Add Wallet
          </button>
        </div>
      </div>

      {/* Total Balance Card */}
      <div className="rounded-2xl border border-border bg-primary p-6 text-white dark:text-navy-deep shadow-card">
        <p className="text-xs font-medium uppercase tracking-wider text-emerald-100">
          Total Active Wallet Balance
        </p>
        <p className="mt-1 font-heading text-3xl font-bold">
          {formatCurrency(totalBalanceMinor, user?.preferredCurrency ?? 'INR')}
        </p>
      </div>

      <div className="flex items-center justify-between">
        <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => setIncludeArchived(e.target.checked)}
            className="rounded border-border text-primary focus:ring-primary"
          />
          Show archived wallets
        </label>
      </div>

      {actionMutation.error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {actionMutation.error instanceof Error
            ? actionMutation.error.message
            : 'Wallet action failed'}
        </div>
      )}

      {walletsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-gray-200/70" />
          ))}
        </div>
      ) : wallets.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
          <p className="font-heading text-lg font-semibold text-ink">No wallets yet</p>
          <p className="mt-1 text-sm text-ink-muted">
            Create your first Cash, Bank, or UPI wallet to start tracking expenses.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {wallets.map((w) => (
            <div
              key={w.id}
              className={`rounded-2xl border bg-surface p-5 shadow-card ${
                w.isArchived ? 'border-border opacity-70' : 'border-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="inline-block rounded-full bg-primary-light px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {WALLET_TYPE_LABELS[w.type]}
                  </span>
                  <h3 className="mt-2 font-heading text-lg font-bold text-ink">{w.name}</h3>
                </div>
                {w.isDefault && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                    <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                    Default
                  </span>
                )}
              </div>

              <p className="mt-3 font-heading text-2xl font-bold text-primary">
                {formatCurrency(w.currentBalanceMinor, w.currency)}
              </p>
              <p className="mt-0.5 text-xs text-ink-muted">
                Opening: {formatCurrency(w.openingBalanceMinor, w.currency)}
              </p>
              {w.description && <p className="mt-2 text-xs text-ink-muted">{w.description}</p>}

              <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                {!w.isArchived && (
                  <>
                    <button
                      type="button"
                      onClick={() => openEdit(w)}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
                    >
                      <Edit2 className="h-3 w-3" />
                      Edit
                    </button>
                    {!w.isDefault && (
                      <button
                        type="button"
                        onClick={() => actionMutation.mutate({ type: 'default', id: w.id })}
                        className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
                      >
                        <Star className="h-3 w-3" />
                        Set Default
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => actionMutation.mutate({ type: 'archive', id: w.id })}
                      className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-xs font-medium text-ink-muted hover:bg-surface-muted"
                    >
                      <Archive className="h-3 w-3" />
                      Archive
                    </button>
                  </>
                )}
                {w.isArchived && (
                  <button
                    type="button"
                    onClick={() => actionMutation.mutate({ type: 'restore', id: w.id })}
                    className="inline-flex items-center gap-1 rounded-lg border border-accent-blue/50 bg-primary-light px-2.5 py-1 text-xs font-semibold text-primary"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Restore
                  </button>
                )}
                {w.currentBalanceMinor === 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`Delete wallet "${w.name}"?`)) {
                        actionMutation.mutate({ type: 'delete', id: w.id });
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Recent Transfers */}
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <h2 className="font-heading text-lg font-bold text-ink">Recent Wallet Transfers</h2>
        {transfersQuery.data?.items.length ? (
          <div className="mt-4 divide-y divide-gray-100">
            {transfersQuery.data.items.map((t) => (
              <div key={t.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-semibold text-ink">
                    {t.fromWalletName ?? 'Source'} → {t.toWalletName ?? 'Destination'}
                  </p>
                  <p className="text-xs text-ink-muted">
                    {new Date(t.transferDate).toLocaleDateString()}
                    {t.notes ? ` • ${t.notes}` : ''}
                  </p>
                </div>
                <span className="font-heading font-bold text-primary">
                  {formatCurrency(t.amountMinor, t.currency)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-2 text-sm text-ink-muted">No wallet transfers recorded yet.</p>
        )}
      </div>

      {/* Create/Edit Wallet Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-ink">
                {editingWallet ? 'Edit Wallet' : 'Create Wallet'}
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFormError(null);
                saveWalletMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              {formError && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-ink">Wallet Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., HDFC Bank"
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-ink">Wallet Type</label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as WalletType)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                  >
                    {WALLET_TYPES.map((wt) => (
                      <option key={wt} value={wt}>
                        {WALLET_TYPE_LABELS[wt]}
                      </option>
                    ))}
                  </select>
                </div>

                {!editingWallet && (
                  <div>
                    <label className="block text-sm font-medium text-ink">Currency</label>
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                      className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-primary"
                    >
                      {Object.keys(SUPPORTED_CURRENCIES).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {!editingWallet && (
                <div>
                  <label className="block text-sm font-medium text-ink">Opening Balance</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={openingMajor}
                    onChange={(e) => setOpeningMajor(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-ink">Description (optional)</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-xl border border-border px-4 py-2 text-sm font-semibold text-ink"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveWalletMutation.isPending}
                  className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-60"
                >
                  {saveWalletMutation.isPending ? 'Saving...' : 'Save Wallet'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showTransferModal && (
        <WalletTransferModal wallets={wallets} onClose={() => setShowTransferModal(false)} />
      )}
    </div>
  );
}
