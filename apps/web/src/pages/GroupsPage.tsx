import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Users, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatCurrency } from '@hisabsetu/calculations';
import {
  GROUP_CATEGORIES,
  GROUP_CATEGORY_LABELS,
  SUPPORTED_CURRENCIES,
  type CurrencyCode,
  type GroupCategory,
} from '@hisabsetu/constants';
import { useAuth } from '@/context/AuthContext';
import { groupApi } from '@/services/groupApi';

export function GroupsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [includeArchived, setIncludeArchived] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<GroupCategory>('friends');
  const [currency, setCurrency] = useState<CurrencyCode>(user?.preferredCurrency ?? 'INR');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const groupsQuery = useQuery({
    queryKey: ['groups', { includeArchived }],
    queryFn: () => groupApi.listGroups(includeArchived),
  });

  const createMutation = useMutation({
    mutationFn: () => {
      if (!name.trim()) throw new Error('Group name is required');
      return groupApi.createGroup({
        name: name.trim(),
        description: description.trim() || undefined,
        category,
        currency,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['groups'] });
      setShowCreateModal(false);
      setName('');
      setDescription('');
    },
    onError: (err) => setErrorMsg(err instanceof Error ? err.message : 'Failed to create group'),
  });

  const groups = groupsQuery.data?.groups ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Groups</h1>
          <p className="text-sm text-ink-muted">
            Split shared expenses and settle balances with friends, family, or roommates.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowCreateModal(true);
          }}
          className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4" />
          Create Group
        </button>
      </div>

      <label className="inline-flex items-center gap-2 text-sm text-ink-muted">
        <input
          type="checkbox"
          checked={includeArchived}
          onChange={(e) => setIncludeArchived(e.target.checked)}
          className="rounded border-border text-primary"
        />
        Show archived groups
      </label>

      {groupsQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-40 animate-pulse rounded-2xl bg-gray-200/70" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border bg-surface p-12 text-center">
          <Users className="mx-auto h-8 w-8 text-primary" />
          <p className="mt-3 font-heading text-lg font-semibold text-ink">No groups yet</p>
          <p className="mt-1 text-sm text-ink-muted">
            Create a group to split bills, track who paid, and settle up cleanly.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((g) => {
            const net = g.myNetBalanceMinor ?? 0;
            return (
              <Link
                key={g.id}
                to={`/groups/${g.id}`}
                className={`block rounded-2xl border bg-surface p-5 shadow-card transition-shadow hover:shadow-md ${
                  g.status === 'archived' ? 'border-border opacity-70' : 'border-border'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-primary-light px-2.5 py-0.5 text-[11px] font-semibold text-primary">
                    {GROUP_CATEGORY_LABELS[g.category]}
                  </span>
                  <span className="text-xs text-ink-muted">{g.memberCount} members</span>
                </div>

                <h3 className="mt-3 font-heading text-lg font-bold text-ink">{g.name}</h3>
                {g.description && (
                  <p className="mt-1 truncate text-xs text-ink-muted">{g.description}</p>
                )}

                <div className="mt-4 border-t border-gray-100 pt-3">
                  <p className="text-[11px] uppercase tracking-wide text-ink-muted">
                    Group Balance
                  </p>
                  <p
                    className={`font-heading text-base font-bold ${
                      net > 0 ? 'text-success' : net < 0 ? 'text-red-600' : 'text-ink-muted'
                    }`}
                  >
                    {net > 0
                      ? `You receive ${formatCurrency(net, g.currency)}`
                      : net < 0
                        ? `You owe ${formatCurrency(-net, g.currency)}`
                        : 'Settled up'}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
      )}

      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-ink">Create Group</h2>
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
                setErrorMsg(null);
                createMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {errorMsg}
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-ink">Group Name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Goa Trip 2026"
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm outline-none focus:border-primary"
                  required
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium text-ink">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as GroupCategory)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  >
                    {GROUP_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {GROUP_CATEGORY_LABELS[c]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-ink">Currency</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm"
                  >
                    {Object.keys(SUPPORTED_CURRENCIES).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-ink">Description (optional)</label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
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
                  disabled={createMutation.isPending}
                  className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-60"
                >
                  {createMutation.isPending ? 'Creating...' : 'Create Group'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
