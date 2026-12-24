import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, CheckCheck, Clock, Plus, Trash2, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import {
  NOTIFICATION_TYPES,
  REMINDER_TYPES,
  type NotificationType,
  type ReminderType,
} from '@hisabsetu/constants';
import { groupApi } from '@/services/groupApi';
import { notificationApi } from '@/services/notificationApi';

type Tab = 'notifications' | 'reminders' | 'preferences';

export function NotificationsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [inviteActionMsg, setInviteActionMsg] = useState<string | null>(null);
  const [inviteActionBusyId, setInviteActionBusyId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('notifications');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState<string>('');
  const [page, setPage] = useState(1);

  // Reminder modal state
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [remTitle, setRemTitle] = useState('');
  const [remDesc, setRemDesc] = useState('');
  const [remType, setRemType] = useState<ReminderType>('personal');
  const [remDate, setRemDate] = useState(new Date(Date.now() + 3600_000).toISOString().slice(0, 16));
  const [remError, setRemError] = useState<string | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ['notifications', { page, unreadOnly, typeFilter }],
    queryFn: () =>
      notificationApi.list({
        page,
        limit: 15,
        unreadOnly,
        type: (typeFilter as NotificationType) || undefined,
      }),
  });

  const remindersQuery = useQuery({
    queryKey: ['reminders'],
    queryFn: () => notificationApi.listReminders(),
    enabled: tab === 'reminders',
  });

  const prefsQuery = useQuery({
    queryKey: ['notification-preferences'],
    queryFn: () => notificationApi.getPreferences(),
    enabled: tab === 'preferences',
  });

  const invalidateNotifs = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['notifications'] }),
      queryClient.invalidateQueries({ queryKey: ['notifications', 'unread-count'] }),
    ]);
  };

  const createReminderMutation = useMutation({
    mutationFn: () => {
      if (!remTitle.trim()) throw new Error('Reminder title is required');
      return notificationApi.createReminder({
        title: remTitle.trim(),
        description: remDesc.trim() || undefined,
        reminderType: remType,
        scheduledAt: new Date(remDate).toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        channels: ['in_app', 'push'],
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['reminders'] });
      setShowReminderModal(false);
      setRemTitle('');
      setRemDesc('');
    },
    onError: (err) => setRemError(err instanceof Error ? err.message : 'Failed to create reminder'),
  });

  const prefsMutation = useMutation({
    mutationFn: (patch: Record<string, boolean | string | null>) =>
      notificationApi.updatePreferences(patch),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['notification-preferences'] }),
  });

  const handleAcceptInvite = async (invitationId: string) => {
    setInviteActionBusyId(invitationId);
    setInviteActionMsg(null);
    try {
      const res = await groupApi.acceptInvitationById(invitationId);
      await Promise.all([
        invalidateNotifs(),
        queryClient.invalidateQueries({ queryKey: ['groups'] }),
      ]);
      navigate(`/groups/${res.groupId}`);
    } catch (err) {
      setInviteActionMsg(err instanceof Error ? err.message : 'Failed to accept invitation');
    } finally {
      setInviteActionBusyId(null);
    }
  };

  const handleDeclineInvite = async (invitationId: string) => {
    setInviteActionBusyId(invitationId);
    setInviteActionMsg(null);
    try {
      await groupApi.declineInvitationById(invitationId);
      await invalidateNotifs();
      setInviteActionMsg('Invitation declined.');
    } catch (err) {
      setInviteActionMsg(err instanceof Error ? err.message : 'Failed to decline invitation');
    } finally {
      setInviteActionBusyId(null);
    }
  };

  const items = notificationsQuery.data?.items ?? [];
  const pagination = notificationsQuery.data?.pagination;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Notifications & Reminders</h1>
          <p className="text-sm text-ink-muted">
            Stay on top of group activity, settlements, receipt scans, and scheduled reminders.
          </p>
        </div>

        <div className="inline-flex rounded-xl border border-border bg-surface p-1 text-xs">
          {(['notifications', 'reminders', 'preferences'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-lg px-3.5 py-1.5 font-semibold capitalize ${
                tab === t ? 'bg-primary text-white dark:text-navy-deep' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      {tab === 'notifications' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-card">
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={unreadOnly}
                  onChange={(e) => {
                    setUnreadOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-border text-primary"
                />
                Unread only
              </label>

              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-border bg-surface px-3 py-1.5 text-sm"
              >
                <option value="">All Types</option>
                {NOTIFICATION_TYPES.map((nt) => (
                  <option key={nt} value={nt}>
                    {nt.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void notificationApi.markAllAsRead().then(invalidateNotifs)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-primary/30 bg-primary-light px-3 py-1.5 text-xs font-semibold text-primary"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </button>
              <button
                type="button"
                onClick={() => void notificationApi.clearRead().then(invalidateNotifs)}
                className="rounded-xl border border-border px-3 py-1.5 text-xs font-semibold text-ink-muted hover:text-ink"
              >
                Clear Read
              </button>
            </div>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
            {inviteActionMsg && (
              <div className="border-b border-border bg-primary-light/30 px-4 py-2 text-xs font-medium text-ink">
                {inviteActionMsg}
              </div>
            )}
            {notificationsQuery.isLoading ? (
              <div className="space-y-2 p-6">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-xl bg-surface-muted" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="p-10 text-center">
                <Bell className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-2 font-heading text-base font-semibold text-ink">
                  You&apos;re all caught up
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {items.map((n) => (
                  <div
                    key={n.id}
                    className={`flex items-start justify-between gap-4 p-4 ${
                      n.isRead ? 'bg-surface' : 'bg-primary-light/25'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        {!n.isRead && <span className="h-2 w-2 rounded-full bg-primary" />}
                        <p className="text-sm font-semibold text-ink">{n.title}</p>
                        <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[10px] font-medium text-ink-muted">
                          {n.type.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-ink-muted">{n.message}</p>
                      <p className="mt-1 text-[11px] text-ink-muted">
                        {new Date(n.createdAt).toLocaleString()}
                      </p>
                      {n.type === 'group_invitation' &&
                        typeof n.metadata?.invitationId === 'string' && (() => {
                          const invId = n.metadata.invitationId;
                          const invStatus =
                            typeof n.metadata.status === 'string' ? n.metadata.status : 'pending';
                          if (invStatus === 'pending') {
                            return (
                              <div className="mt-2.5 flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={inviteActionBusyId === invId}
                                  onClick={() => void handleAcceptInvite(invId)}
                                  className="rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
                                >
                                  Accept Invitation
                                </button>
                                <button
                                  type="button"
                                  disabled={inviteActionBusyId === invId}
                                  onClick={() => void handleDeclineInvite(invId)}
                                  className="rounded-lg border border-border bg-surface px-3 py-1 text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50"
                                >
                                  Decline Invitation
                                </button>
                              </div>
                            );
                          }
                          return (
                            <p className="mt-2 text-[11px] font-semibold capitalize text-ink-muted">
                              Status: {invStatus}
                            </p>
                          );
                        })()}
                    </div>
                    <div className="flex shrink-0 gap-1">
                      {!n.isRead && (
                        <button
                          type="button"
                          onClick={() => void notificationApi.markAsRead(n.id).then(invalidateNotifs)}
                          className="rounded-lg p-1.5 text-primary hover:bg-primary-light"
                          title="Mark as read"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void notificationApi.deleteNotification(n.id).then(invalidateNotifs)
                        }
                        className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                        title="Delete"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border px-4 py-3 text-xs">
                <span>
                  Page {pagination.page} of {pagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => p - 1)}
                    className="rounded-lg border px-3 py-1 disabled:opacity-50"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="rounded-lg border px-3 py-1 disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'reminders' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setRemError(null);
                setShowReminderModal(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" />
              New Reminder
            </button>
          </div>

          <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-card">
            {(remindersQuery.data?.reminders ?? []).length === 0 ? (
              <div className="p-10 text-center">
                <Clock className="mx-auto h-8 w-8 text-primary" />
                <p className="mt-2 font-heading text-base font-semibold text-ink">
                  No scheduled reminders
                </p>
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {(remindersQuery.data?.reminders ?? []).map((r) => (
                  <div key={r.id} className="flex items-center justify-between p-4 text-sm">
                    <div>
                      <p className="font-semibold text-ink">{r.title}</p>
                      <p className="text-xs text-ink-muted">
                        {new Date(r.scheduledAt).toLocaleString()} ({r.timezone}) • Status: {r.status}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      {r.status === 'scheduled' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              void notificationApi
                                .completeReminder(r.id)
                                .then(() => queryClient.invalidateQueries({ queryKey: ['reminders'] }))
                            }
                            className="rounded-lg border border-accent-blue/50 px-2.5 py-1 text-xs font-semibold text-primary"
                          >
                            Complete
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void notificationApi
                                .cancelReminder(r.id)
                                .then(() => queryClient.invalidateQueries({ queryKey: ['reminders'] }))
                            }
                            className="rounded-lg border border-border px-2.5 py-1 text-xs font-semibold text-ink-muted"
                          >
                            Cancel
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          void notificationApi
                            .deleteReminder(r.id)
                            .then(() => queryClient.invalidateQueries({ queryKey: ['reminders'] }))
                        }
                        className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'preferences' && prefsQuery.data?.preferences && (
        <div className="rounded-2xl border border-border bg-surface p-6 shadow-card">
          <h2 className="font-heading text-lg font-bold text-ink">Notification Preferences</h2>
          <div className="mt-4 space-y-3 text-sm">
            {(
              [
                ['inAppEnabled', 'In-App Notifications'],
                ['pushEnabled', 'Mobile Push Notifications'],
                ['emailEnabled', 'Email Notifications (Brevo)'],
                ['groupAlerts', 'Group Activity Alerts'],
                ['settlementAlerts', 'Settlement Alerts'],
                ['receiptAlerts', 'Receipt OCR Alerts'],
                ['reminderAlerts', 'Scheduled Reminders'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between py-1">
                <span className="font-medium text-ink">{label}</span>
                <input
                  type="checkbox"
                  checked={Boolean(prefsQuery.data.preferences[key])}
                  onChange={(e) => prefsMutation.mutate({ [key]: e.target.checked })}
                  className="h-4 w-4 rounded border-border text-primary"
                />
              </label>
            ))}
            <div className="flex items-center justify-between border-t border-gray-100 pt-3">
              <span className="font-medium text-ink-muted">
                Security-Critical Alerts (Always Enabled)
              </span>
              <input type="checkbox" checked disabled className="h-4 w-4" />
            </div>
          </div>
        </div>
      )}

      {showReminderModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="font-heading text-xl font-bold text-ink">Create Reminder</h2>
              <button type="button" onClick={() => setShowReminderModal(false)}>
                <X className="h-5 w-5 text-ink-muted" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setRemError(null);
                createReminderMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              {remError && (
                <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                  {remError}
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-ink">Title</label>
                <input
                  type="text"
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  placeholder="e.g., Log electricity bill"
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Type</label>
                <select
                  value={remType}
                  onChange={(e) => setRemType(e.target.value as ReminderType)}
                  className="mt-1 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm capitalize"
                >
                  {REMINDER_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Scheduled Date & Time</label>
                <input
                  type="datetime-local"
                  value={remDate}
                  onChange={(e) => setRemDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3 py-2 text-sm"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink">Description (optional)</label>
                <input
                  type="text"
                  value={remDesc}
                  onChange={(e) => setRemDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-border px-3.5 py-2 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={createReminderMutation.isPending}
                className="w-full rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep"
              >
                {createReminderMutation.isPending ? 'Scheduling...' : 'Schedule Reminder'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
