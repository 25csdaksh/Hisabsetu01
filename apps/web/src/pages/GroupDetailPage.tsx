import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, CheckCircle2, Pencil, Plus, RotateCcw, Trash2, UserPlus, X } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { formatCurrency, fromMinorUnits, toMinorUnits } from '@hisabsetu/calculations';
import {
  GROUP_CATEGORIES,
  GROUP_CATEGORY_LABELS,
  SPLIT_METHOD_LABELS,
  type GroupCategory,
} from '@hisabsetu/constants';
import type { SuggestedSettlementDTO } from '@hisabsetu/shared';
import { AddGroupExpenseModal } from '@/components/groups/AddGroupExpenseModal';
import { useAuth } from '@/context/AuthContext';
import { groupApi } from '@/services/groupApi';

type TabKey = 'overview' | 'expenses' | 'balances' | 'settlements' | 'members' | 'activity';

export function GroupDetailPage({ initialTab = 'overview' }: { initialTab?: TabKey }) {
  const { groupId = '' } = useParams<{ groupId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<TabKey>(initialTab);
  const [showAddExpense, setShowAddExpense] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);

  const [settleTarget, setSettleTarget] = useState<SuggestedSettlementDTO | null>(null);
  const [settleMajor, setSettleMajor] = useState('');
  const [settleNote, setSettleNote] = useState('');
  const [settleError, setSettleError] = useState<string | null>(null);

  const [showEditGroup, setShowEditGroup] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<GroupCategory>('friends');
  const [expandedExpenseId, setExpandedExpenseId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);

  const groupQuery = useQuery({
    queryKey: ['group', groupId, 'details'],
    queryFn: () => groupApi.getGroup(groupId),
    enabled: Boolean(groupId),
  });

  const summaryQuery = useQuery({
    queryKey: ['group', groupId, 'summary'],
    queryFn: () => groupApi.getSummary(groupId),
    enabled: Boolean(groupId),
  });

  const expensesQuery = useQuery({
    queryKey: ['group', groupId, 'expenses'],
    queryFn: () => groupApi.listExpenses(groupId, { page: 1, limit: 30 }),
    enabled: Boolean(groupId),
  });

  const settlementsQuery = useQuery({
    queryKey: ['group', groupId, 'settlements'],
    queryFn: () => groupApi.listSettlements(groupId),
    enabled: Boolean(groupId),
  });

  const activityQuery = useQuery({
    queryKey: ['group', groupId, 'activity'],
    queryFn: () => groupApi.getActivity(groupId),
    enabled: Boolean(groupId) && tab === 'activity',
  });

  const invitationsQuery = useQuery({
    queryKey: ['group', groupId, 'invitations'],
    queryFn: () => groupApi.listGroupInvitations(groupId),
    enabled: Boolean(groupId) && (tab === 'members' || tab === 'overview'),
  });

  const invalidateGroup = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['group', groupId] }),
      queryClient.invalidateQueries({ queryKey: ['groups'] }),
    ]);
  };

  const inviteMutation = useMutation({
    mutationFn: () => groupApi.inviteMember(groupId, inviteEmail),
    onSuccess: (res) => {
      setInviteEmail('');
      setInviteMsg(
        res.emailSent
          ? 'Invitation created. Registered users receive an in-app notification immediately, and email was sent via Brevo.'
          : 'Invitation created! Registered users receive an in-app notification immediately (email delivery skipped or unavailable).'
      );
      void invalidateGroup();
    },
    onError: (err) => setInviteMsg(err instanceof Error ? err.message : 'Invitation failed'),
  });

  const settleMutation = useMutation({
    mutationFn: () => {
      if (!settleTarget || !group) throw new Error('Invalid settlement');
      const amt = Number(settleMajor);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be positive');
      return groupApi.createSettlement(groupId, {
        fromUserId: settleTarget.fromUserId,
        toUserId: settleTarget.toUserId,
        amountMinor: toMinorUnits(amt, group.currency),
        notes: settleNote.trim() || undefined,
        idempotencyKey: `grp_set_${crypto.randomUUID()}`,
      });
    },
    onSuccess: async () => {
      await invalidateGroup();
      setSettleTarget(null);
    },
    onError: (err) => setSettleError(err instanceof Error ? err.message : 'Settlement failed'),
  });

  const editGroupMutation = useMutation({
    mutationFn: () =>
      groupApi.updateGroup(groupId, {
        name: editName.trim(),
        description: editDescription.trim() || undefined,
        category: editCategory,
      }),
    onSuccess: async () => {
      await invalidateGroup();
      setShowEditGroup(false);
    },
    onError: (err) => setEditError(err instanceof Error ? err.message : 'Failed to update group'),
  });

  const group = groupQuery.data?.group;
  const summary = summaryQuery.data;
  const myMembership = group?.members.find((m) => m.userId === user?.id);
  const isAdmin = myMembership?.role === 'admin';

  if (groupQuery.isLoading) {
    return <div className="h-48 animate-pulse rounded-2xl bg-gray-200/70" />;
  }

  if (!group) {
    return (
      <div className="rounded-2xl bg-surface p-8 text-center">
        <p className="font-heading text-lg font-bold text-ink">Group not found</p>
      </div>
    );
  }

  const isArchived = group.status === 'archived';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">{group.name}</h1>
          <p className="text-sm text-ink-muted">
            {group.memberCount} members • {group.currency} •{' '}
            {isArchived ? 'Archived (Read-Only)' : 'Active'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!isArchived && (
            <button
              type="button"
              onClick={() => setShowAddExpense(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
              Add Expense
            </button>
          )}
          {isAdmin && !isArchived && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditName(group.name);
                  setEditDescription(group.description ?? '');
                  setEditCategory(group.category);
                  setEditError(null);
                  setShowEditGroup(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-muted"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Group
              </button>
              <button
                type="button"
                onClick={() => {
                  setInviteMsg(null);
                  setShowInvite(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-light px-3.5 py-2 text-sm font-semibold text-primary"
              >
                <UserPlus className="h-4 w-4" />
                Invite
              </button>
            </>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() =>
                void (isArchived
                  ? groupApi.restoreGroup(groupId).then(invalidateGroup)
                  : groupApi.archiveGroup(groupId).then(invalidateGroup))
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs font-semibold text-ink"
            >
              {isArchived ? <RotateCcw className="h-3.5 w-3.5" /> : <Archive className="h-3.5 w-3.5" />}
              {isArchived ? 'Restore' : 'Archive'}
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-1 border-b border-border pb-2">
        {(['overview', 'expenses', 'balances', 'settlements', 'members', 'activity'] as const).map(
          (t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-semibold capitalize ${
                tab === t ? 'bg-primary text-white dark:text-navy-deep' : 'text-ink-muted hover:bg-surface-muted'
              }`}
            >
              {t}
            </button>
          )
        )}
      </div>

      {/* Tab Content */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="hs-navy-card rounded-2xl p-5 shadow-card">
              <p className="text-xs uppercase tracking-wider text-[#9DB9DC]">Total Group Expenses</p>
              <p className="mt-2 font-heading text-2xl font-bold tabular-nums">
                {formatCurrency(summary?.totalExpensesMinor ?? 0, group.currency)}
              </p>
              <p className="mt-1 text-xs text-slate-300">{summary?.expenseCount ?? 0} expenses</p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <p className="text-xs uppercase tracking-wider text-ink-muted">Total Settled</p>
              <p className="mt-2 font-heading text-2xl font-bold text-ink tabular-nums">
                {formatCurrency(summary?.totalSettlementsMinor ?? 0, group.currency)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {summary?.settlementCount ?? 0} settlements
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
              <p className="text-xs uppercase tracking-wider text-ink-muted">Outstanding</p>
              <p className="mt-2 font-heading text-2xl font-bold text-ink tabular-nums">
                {formatCurrency(summary?.outstandingTotalMinor ?? 0, group.currency)}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {summary?.suggestions.length ?? 0} suggested transfers
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-base font-bold text-ink">
                Members ({group.members.length})
              </h2>
              <button
                type="button"
                onClick={() => setTab('members')}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Manage members →
              </button>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {group.members.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center gap-3 rounded-xl border border-border bg-background/60 p-3"
                >
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#11161A] text-xs font-bold text-[#A3F738]">
                    {m.fullName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-ink">{m.fullName}</p>
                    <p className="truncate text-xs text-ink-muted">
                      {m.email} • {m.role}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'expenses' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          {(expensesQuery.data?.items ?? []).length === 0 ? (
            <p className="p-8 text-center text-sm text-ink-muted">No group expenses yet.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {(expensesQuery.data?.items ?? []).map((exp) => {
                const expPayers =
                  exp.payers && exp.payers.length > 0
                    ? exp.payers
                    : [
                        {
                          userId: exp.paidByUserId,
                          userName: exp.paidByName ?? 'Member',
                          paidMinor: exp.totalAmountMinor,
                        },
                      ];
                const isExpanded = expandedExpenseId === exp.id;
                const payerSummary =
                  expPayers.length > 1
                    ? `${expPayers.length} payers (${expPayers
                        .map((p) => `${p.userName ?? 'Member'} ${formatCurrency(p.paidMinor, exp.currency)}`)
                        .join(', ')})`
                    : expPayers[0].userName ?? 'Member';

                return (
                  <div key={exp.id} className="p-4">
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setExpandedExpenseId(isExpanded ? null : exp.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <p className="font-semibold text-ink">{exp.title}</p>
                        <p className="text-xs text-ink-muted">
                          Paid by {payerSummary} •{' '}
                          {SPLIT_METHOD_LABELS[exp.splitMethod] ?? exp.splitMethod} split •{' '}
                          {exp.splits.length} participant(s) •{' '}
                          {new Date(exp.expenseDate).toLocaleDateString()}
                        </p>
                      </button>
                      <div className="flex shrink-0 items-center gap-3">
                        <span className="font-heading font-bold text-primary tabular-nums">
                          {formatCurrency(exp.totalAmountMinor, exp.currency)}
                        </span>
                        {!isArchived && (isAdmin || exp.createdByUserId === user?.id) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (window.confirm(`Delete "${exp.title}"?`)) {
                                void groupApi.deleteExpense(groupId, exp.id).then(invalidateGroup);
                              }
                            }}
                            className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="mt-3 grid gap-3 rounded-xl border border-border bg-background/60 p-3.5 text-xs sm:grid-cols-2">
                        <div>
                          <p className="font-semibold uppercase text-ink-muted">Payers</p>
                          <div className="mt-1.5 space-y-1">
                            {expPayers.map((p) => (
                              <div key={p.userId} className="flex justify-between gap-2">
                                <span className="text-ink">{p.userName ?? 'Member'}</span>
                                <span className="font-semibold text-ink tabular-nums">
                                  {formatCurrency(p.paidMinor, exp.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div>
                          <p className="font-semibold uppercase text-ink-muted">
                            Participants ({exp.splits.length})
                          </p>
                          <div className="mt-1.5 space-y-1">
                            {exp.splits.map((s) => (
                              <div key={s.userId} className="flex justify-between gap-2">
                                <span className="text-ink">{s.userName ?? 'Member'}</span>
                                <span className="font-semibold text-primary tabular-nums">
                                  {formatCurrency(s.shareMinor, exp.currency)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>

                        {(exp.description || exp.notes) && (
                          <div className="sm:col-span-2 border-t border-border pt-2 text-ink-muted">
                            {exp.description && <p>Summary: {exp.description}</p>}
                            {exp.notes && <p>Notes: {exp.notes}</p>}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'balances' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-heading text-lg font-bold text-ink">Member Net Balances</h2>
            <div className="mt-4 divide-y divide-gray-100">
              {(summary?.balances ?? []).map((b) => (
                <div key={b.userId} className="flex items-center justify-between py-3 text-sm">
                  <div>
                    <p className="font-semibold text-ink">{b.fullName}</p>
                    <p className="text-xs text-ink-muted">
                      Paid {formatCurrency(b.totalPaidMinor, group.currency)} • Share{' '}
                      {formatCurrency(b.totalShareMinor, group.currency)}
                    </p>
                  </div>
                  <span
                    className={`font-heading font-bold ${
                      b.netBalanceMinor > 0
                        ? 'text-success'
                        : b.netBalanceMinor < 0
                          ? 'text-red-600'
                          : 'text-ink-muted'
                    }`}
                  >
                    {b.netBalanceMinor > 0
                      ? `+${formatCurrency(b.netBalanceMinor, group.currency)}`
                      : b.netBalanceMinor < 0
                        ? `-${formatCurrency(-b.netBalanceMinor, group.currency)}`
                        : formatCurrency(0, group.currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
            <h2 className="font-heading text-lg font-bold text-ink">Suggested Settlements</h2>
            {(summary?.suggestions ?? []).length === 0 ? (
              <p className="mt-4 text-sm text-success">Everyone is settled up!</p>
            ) : (
              <div className="mt-4 space-y-3">
                {summary?.suggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between rounded-xl border border-border bg-background p-3.5"
                  >
                    <div className="text-sm">
                      <span className="font-semibold text-ink">{s.fromUserName}</span> pays{' '}
                      <span className="font-semibold text-ink">{s.toUserName}</span>
                      <p className="font-heading text-base font-bold text-primary">
                        {formatCurrency(s.amountMinor, group.currency)}
                      </p>
                    </div>
                    {!isArchived && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettleTarget(s);
                          setSettleMajor(String(fromMinorUnits(s.amountMinor, group.currency)));
                          setSettleNote('');
                          setSettleError(null);
                        }}
                        className="inline-flex items-center gap-1 rounded-xl bg-primary px-3 py-1.5 text-xs font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Settle
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'settlements' && (
        <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
          {(settlementsQuery.data?.settlements ?? []).length === 0 ? (
            <p className="p-8 text-center text-sm text-ink-muted">No settlements recorded yet.</p>
          ) : (
            <div className="divide-y divide-gray-100">
              {(settlementsQuery.data?.settlements ?? []).map((st) => (
                <div key={st.id} className="flex items-center justify-between p-4 text-sm">
                  <div>
                    <p className="font-semibold text-ink">
                      {st.fromUserName ?? 'Member'} → {st.toUserName ?? 'Member'}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {new Date(st.settledAt).toLocaleDateString()} • Status: {st.status}
                      {st.notes ? ` • ${st.notes}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-heading font-bold text-primary">
                      {formatCurrency(st.amountMinor, st.currency)}
                    </span>
                    {!isArchived && st.status === 'completed' && (isAdmin || st.createdByUserId === user?.id) && (
                      <button
                        type="button"
                        onClick={() =>
                          void groupApi.reverseSettlement(groupId, st.id).then(invalidateGroup)
                        }
                        className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-semibold text-red-600"
                      >
                        Reverse
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'members' && (
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg font-bold text-ink">Group Members</h2>
            <button
              type="button"
              onClick={() => {
                if (window.confirm('Leave this group?')) {
                  void groupApi
                    .leaveGroup(groupId)
                    .then(() => navigate('/groups'))
                    .catch((e) => alert(e instanceof Error ? e.message : 'Cannot leave group'));
                }
              }}
              className="rounded-lg border border-red-200 px-3 py-1 text-xs font-semibold text-red-600"
            >
              Leave Group
            </button>
          </div>

          <div className="mt-4 divide-y divide-gray-100">
            {group.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between py-3 text-sm">
                <div>
                  <p className="font-semibold text-ink">{m.fullName}</p>
                  <p className="text-xs text-ink-muted">
                    {m.email} • Role: {m.role}
                  </p>
                </div>
                {isAdmin && m.userId !== user?.id && !isArchived && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void groupApi
                          .updateMemberRole(groupId, m.id, m.role === 'admin' ? 'member' : 'admin')
                          .then(invalidateGroup)
                      }
                      className="rounded-lg border border-border px-2.5 py-1 text-xs font-medium"
                    >
                      {m.role === 'admin' ? 'Make Member' : 'Make Admin'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void groupApi
                          .removeMember(groupId, m.id)
                          .then(invalidateGroup)
                          .catch((e) => alert(e instanceof Error ? e.message : 'Cannot remove'))
                      }
                      className="rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>

          {isAdmin && (invitationsQuery.data?.invitations ?? []).filter((i) => i.status === 'pending').length > 0 && (
            <div className="mt-6 border-t border-border pt-4">
              <h3 className="text-sm font-semibold text-ink">Pending Invitations</h3>
              <div className="mt-2 divide-y divide-border">
                {(invitationsQuery.data?.invitations ?? [])
                  .filter((i) => i.status === 'pending')
                  .map((inv) => (
                    <div key={inv.id} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-medium text-ink">{inv.inviteeEmail}</p>
                        <p className="text-ink-muted">
                          Invited {new Date(inv.createdAt).toLocaleDateString()} • Pending acceptance
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          void groupApi.revokeInvitation(groupId, inv.id).then(invalidateGroup)
                        }
                        className="rounded-lg border border-red-200 px-2.5 py-1 font-medium text-red-600"
                      >
                        Revoke
                      </button>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'activity' && (
        <div className="rounded-2xl border border-border bg-surface p-5 shadow-card">
          <h2 className="font-heading text-lg font-bold text-ink">Group Audit Activity</h2>
          <div className="mt-3 divide-y divide-gray-100 text-xs">
            {(activityQuery.data?.logs ?? []).map((l) => (
              <div key={l.id} className="flex justify-between py-2.5">
                <span>
                  <strong>{l.actorName ?? 'Member'}</strong> — {l.action}
                </span>
                <span className="text-ink-muted">{new Date(l.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {showAddExpense && (
        <AddGroupExpenseModal
          groupId={groupId}
          currency={group.currency}
          members={group.members}
          currentUserId={user?.id ?? ''}
          onClose={() => setShowAddExpense(false)}
        />
      )}

      {showInvite && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-ink">Invite Member</h2>
              <button type="button" onClick={() => setShowInvite(false)}>
                <X className="h-5 w-5 text-ink-muted" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setInviteMsg(null);
                inviteMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              {inviteMsg && (
                <div className="rounded-lg bg-primary-light px-3 py-2 text-xs text-primary">
                  {inviteMsg}
                </div>
              )}
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="friend@example.com"
                className="w-full rounded-xl border border-border px-3.5 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={inviteMutation.isPending}
                className="w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep"
              >
                {inviteMutation.isPending ? 'Sending...' : 'Send Invitation'}
              </button>
            </form>
          </div>
        </div>
      )}

      {settleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-ink">Record Settlement</h2>
              <button type="button" onClick={() => setSettleTarget(null)}>
                <X className="h-5 w-5 text-ink-muted" />
              </button>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              {settleTarget.fromUserName} → {settleTarget.toUserName}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSettleError(null);
                settleMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              {settleError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {settleError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-ink">
                  Amount ({group.currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={settleMajor}
                  onChange={(e) => setSettleMajor(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Note (optional)</label>
                <input
                  type="text"
                  value={settleNote}
                  onChange={(e) => setSettleNote(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={settleMutation.isPending}
                className="w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep"
              >
                {settleMutation.isPending ? 'Recording...' : 'Confirm Settlement'}
              </button>
            </form>
          </div>
        </div>
      )}

      {showEditGroup && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-lg font-bold text-ink">Edit Group Details</h2>
              <button
                type="button"
                onClick={() => setShowEditGroup(false)}
                className="rounded-lg p-1 text-ink-muted hover:bg-surface-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setEditError(null);
                editGroupMutation.mutate();
              }}
              className="mt-4 space-y-3"
            >
              {editError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {editError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-ink">Group Name</label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink"
                  minLength={2}
                  maxLength={80}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Category</label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value as GroupCategory)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink"
                >
                  {GROUP_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {GROUP_CATEGORY_LABELS[c]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Description (optional)</label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  maxLength={250}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3.5 py-2 text-sm text-ink"
                />
              </div>
              <button
                type="submit"
                disabled={editGroupMutation.isPending}
                className="w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
              >
                {editGroupMutation.isPending ? 'Saving...' : 'Save Group Changes'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
