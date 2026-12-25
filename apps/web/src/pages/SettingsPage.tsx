import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Coins,
  Database,
  Globe,
  KeyRound,
  Monitor,
  Moon,
  Shield,
  Sun,
  User,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  DATE_FORMATS,
  FIRST_DAY_OF_WEEK,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
  TIME_FORMATS,
  type CurrencyCode,
  type DateFormat,
  type FirstDayOfWeek,
  type LanguageCode,
  type ThemePreference,
  type TimeFormat,
} from '@hisabsetu/constants';
import { useAuth } from '@/context/AuthContext';
import { settingsApi } from '@/services/settingsApi';
import { tSettings } from '@/utils/i18n';
import { applyThemePreference } from '@/utils/theme';

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { refreshSession, logout } = useAuth();
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => settingsApi.getSettings(),
  });

  const user = settingsQuery.data?.user;
  const sessions = settingsQuery.data?.activeSessions ?? [];
  const securityEvents = settingsQuery.data?.recentSecurityEvents ?? [];

  // Profile form state
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [upiId, setUpiId] = useState('');
  const [upiDisplayName, setUpiDisplayName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [emailPassword, setEmailPassword] = useState('');
  const [emailOtp, setEmailOtp] = useState('');
  const [emailOtpSent, setEmailOtpSent] = useState(false);

  // Locale & Currency state
  const [language, setLanguage] = useState<LanguageCode>('en');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [dateFormat, setDateFormat] = useState<DateFormat>('DD/MM/YYYY');
  const [timeFormat, setTimeFormat] = useState<TimeFormat>('12h');
  const [firstDayOfWeek, setFirstDayOfWeek] = useState<FirstDayOfWeek>('monday');
  const [currency, setCurrency] = useState<CurrencyCode>('INR');

  // Notification preferences state
  const [inAppEnabled, setInAppEnabled] = useState(true);
  const [emailEnabled, setEmailEnabled] = useState(true);
  const [receiptAlerts, setReceiptAlerts] = useState(true);
  const [reminderAlerts, setReminderAlerts] = useState(true);
  const [quietHoursStart, setQuietHoursStart] = useState('');
  const [quietHoursEnd, setQuietHoursEnd] = useState('');
  const [notificationLanguage, setNotificationLanguage] = useState<LanguageCode>('en');

  // Password & Lifecycle state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [deactivatePassword, setDeactivatePassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePhrase, setDeletePhrase] = useState('');

  useEffect(() => {
    if (!user) return;
    setFullName(user.fullName);
    setPhoneNumber(user.phoneNumber ?? '');
    setUpiId(user.upiId ?? '');
    setUpiDisplayName(user.upiDisplayName ?? '');
    setLanguage(user.language);
    setTimezone(user.notificationPreferences.timezone || 'Asia/Kolkata');
    setDateFormat((user.dateFormat as DateFormat) || 'DD/MM/YYYY');
    setTimeFormat(user.timeFormat || '12h');
    setFirstDayOfWeek(user.firstDayOfWeek || 'monday');
    setCurrency(user.preferredCurrency);
    setInAppEnabled(user.notificationPreferences.inAppEnabled);
    setEmailEnabled(user.notificationPreferences.emailEnabled);
    setReceiptAlerts(user.notificationPreferences.receiptAlerts);
    setReminderAlerts(user.notificationPreferences.reminderAlerts);
    setQuietHoursStart(user.notificationPreferences.quietHoursStart ?? '');
    setQuietHoursEnd(user.notificationPreferences.quietHoursEnd ?? '');
    setNotificationLanguage(user.notificationPreferences.notificationLanguage || 'en');
    applyThemePreference(user.theme);
  }, [user]);

  const handleSuccess = (msg: string) => {
    setErrorMsg(null);
    setNotice(msg);
    void queryClient.invalidateQueries({ queryKey: ['settings'] });
    void refreshSession();
  };

  const handleError = (err: unknown) => {
    setNotice(null);
    setErrorMsg(err instanceof Error ? err.message : 'Operation failed');
  };

  const profileMutation = useMutation({
    mutationFn: () =>
      settingsApi.updateProfile({
        fullName: fullName.trim(),
        phoneNumber: phoneNumber.trim() || null,
        upiId: upiId.trim() || null,
        upiDisplayName: upiDisplayName.trim() || null,
      }),
    onSuccess: () => handleSuccess('Profile updated successfully.'),
    onError: handleError,
  });

  const requestEmailMutation = useMutation({
    mutationFn: () =>
      settingsApi.requestEmailChange({ newEmail: newEmail.trim(), currentPassword: emailPassword }),
    onSuccess: () => {
      setEmailOtpSent(true);
      handleSuccess('Verification OTP requested for your new email address.');
    },
    onError: handleError,
  });

  const verifyEmailMutation = useMutation({
    mutationFn: () =>
      settingsApi.verifyEmailChange({ newEmail: newEmail.trim(), otp: emailOtp.trim() }),
    onSuccess: () => {
      setEmailOtpSent(false);
      setNewEmail('');
      setEmailPassword('');
      setEmailOtp('');
      handleSuccess('Email address verified and updated.');
    },
    onError: handleError,
  });

  const themeMutation = useMutation({
    mutationFn: (theme: ThemePreference) => {
      applyThemePreference(theme);
      return settingsApi.updateAppearance(theme);
    },
    onSuccess: () => handleSuccess('Theme preference saved.'),
    onError: handleError,
  });

  const localeMutation = useMutation({
    mutationFn: () =>
      settingsApi.updateLocale({
        language,
        timezone: timezone.trim(),
        dateFormat,
        timeFormat,
        firstDayOfWeek,
      }),
    onSuccess: () => handleSuccess('Language and regional settings updated.'),
    onError: handleError,
  });

  const currencyMutation = useMutation({
    mutationFn: () => settingsApi.updateCurrency(currency),
    onSuccess: () => handleSuccess('Display currency updated (stored amounts unchanged).'),
    onError: handleError,
  });

  const notificationsMutation = useMutation({
    mutationFn: () =>
      settingsApi.updateNotifications({
        inAppEnabled,
        emailEnabled,
        receiptAlerts,
        reminderAlerts,
        quietHoursStart: quietHoursStart || undefined,
        quietHoursEnd: quietHoursEnd || undefined,
        notificationLanguage,
      }),
    onSuccess: () => handleSuccess('Notification preferences updated.'),
    onError: handleError,
  });

  const passwordMutation = useMutation({
    mutationFn: () =>
      settingsApi.changePassword({ currentPassword, newPassword, confirmNewPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      handleSuccess('Password changed and other active sessions revoked.');
    },
    onError: handleError,
  });

  const revokeSessionMutation = useMutation({
    mutationFn: (id: string) => settingsApi.revokeSession(id),
    onSuccess: () => handleSuccess('Session revoked.'),
    onError: handleError,
  });

  const logoutAllMutation = useMutation({
    mutationFn: () => settingsApi.logoutAll(),
    onSuccess: async () => {
      await logout();
    },
    onError: handleError,
  });

  const deactivateMutation = useMutation({
    mutationFn: () => settingsApi.deactivateAccount({ currentPassword: deactivatePassword }),
    onSuccess: async () => {
      await logout();
    },
    onError: handleError,
  });

  const deleteMutation = useMutation({
    mutationFn: () =>
      settingsApi.deleteAccount({
        currentPassword: deletePassword,
        confirmPhrase: deletePhrase as 'DELETE MY ACCOUNT',
      }),
    onSuccess: async () => {
      await logout();
    },
    onError: handleError,
  });

  if (settingsQuery.isLoading) {
    return <p className="text-sm text-ink-muted">Loading settings...</p>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-heading text-2xl font-bold text-ink">
          {tSettings(user?.language, 'settingsTitle')}
        </h1>
        <p className="mt-1 text-sm text-ink-muted">
          {tSettings(user?.language, 'settingsSubtitle')}
        </p>
      </div>

      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-accent-blue/50 bg-primary-light px-4 py-3 text-sm text-ink">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          <span>{notice}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      {/* 1. Profile & Email */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <User className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'profileSection')}
          </h2>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-ink-muted">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">Phone Number</label>
            <input
              type="text"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+91 ..."
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">
              UPI ID (VPA) for Receiving Group Settlements
            </label>
            <input
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              placeholder="name@upi"
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">
              UPI Display Name (optional)
            </label>
            <input
              type="text"
              value={upiDisplayName}
              onChange={(e) => setUpiDisplayName(e.target.value)}
              placeholder="Name shown in UPI app"
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span>
            Current Email: <strong className="text-ink">{user?.email}</strong> (
            {user?.isEmailVerified ? 'Verified' : 'Pending Verification'})
          </span>
          <span>
            Member since:{' '}
            {user?.createdAt ? new Date(user.createdAt).toLocaleDateString() : '—'}
          </span>
        </div>

        <button
          type="button"
          disabled={profileMutation.isPending}
          onClick={() => profileMutation.mutate()}
          className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
        >
          {profileMutation.isPending ? 'Saving...' : tSettings(user?.language, 'saveChanges')}
        </button>

        {/* Email Change */}
        <div className="mt-6 border-t border-border pt-4">
          <h3 className="text-sm font-semibold text-ink">Change Email Address</h3>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <input
              type="email"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              placeholder="New email address"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
            <input
              type="password"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
              placeholder="Current password"
              className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          {emailOtpSent && (
            <div className="mt-3 flex flex-wrap items-center gap-3">
              <input
                type="text"
                value={emailOtp}
                onChange={(e) => setEmailOtp(e.target.value)}
                placeholder="6-digit OTP"
                className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
              />
              <button
                type="button"
                disabled={verifyEmailMutation.isPending}
                onClick={() => verifyEmailMutation.mutate()}
                className="rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white dark:text-navy-deep"
              >
                Verify &amp; Update Email
              </button>
            </div>
          )}
          {!emailOtpSent && (
            <button
              type="button"
              disabled={requestEmailMutation.isPending || !newEmail || !emailPassword}
              onClick={() => requestEmailMutation.mutate()}
              className="mt-3 rounded-xl border border-border px-4 py-2 text-xs font-semibold text-ink hover:bg-primary-light/70 disabled:opacity-50"
            >
              Send Verification OTP
            </button>
          )}
        </div>
      </section>

      {/* 2. Appearance */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Sun className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'appearanceSection')}
          </h2>
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {THEME_PREFERENCES.map((t) => {
            const Icon = t === 'light' ? Sun : t === 'dark' ? Moon : Monitor;
            const active = user?.theme === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => themeMutation.mutate(t)}
                className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium capitalize transition-colors ${
                  active
                    ? 'border-primary bg-primary text-white dark:text-navy-deep'
                    : 'border-border bg-background text-ink hover:bg-primary-light/70'
                }`}
              >
                <Icon className="h-4 w-4" />
                {t}
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Language & Region */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Globe className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'localeSection')}
          </h2>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="block text-xs font-medium text-ink-muted">Language</label>
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value as LanguageCode)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l === 'en' ? 'English' : l === 'hi' ? 'हिन्दी (Hindi)' : 'ગુજરાતી (Gujarati)'}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">Timezone (IANA)</label>
            <input
              type="text"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">Date Format</label>
            <select
              value={dateFormat}
              onChange={(e) => setDateFormat(e.target.value as DateFormat)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {DATE_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">Time Format</label>
            <select
              value={timeFormat}
              onChange={(e) => setTimeFormat(e.target.value as TimeFormat)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {TIME_FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">First Day of Week</label>
            <select
              value={firstDayOfWeek}
              onChange={(e) => setFirstDayOfWeek(e.target.value as FirstDayOfWeek)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {FIRST_DAY_OF_WEEK.map((d) => (
                <option key={d} value={d}>
                  {d.charAt(0).toUpperCase() + d.slice(1)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="button"
          disabled={localeMutation.isPending}
          onClick={() => localeMutation.mutate()}
          className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
        >
          Save Regional Settings
        </button>
      </section>

      {/* 4. Currency */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Coins className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'currencySection')}
          </h2>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Changing display currency updates your default preference only; stored transaction amounts
          and wallet currencies are never converted.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
          >
            {Object.values(SUPPORTED_CURRENCIES).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} ({c.symbol}) — {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={currencyMutation.isPending}
            onClick={() => currencyMutation.mutate()}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
          >
            Save Currency
          </button>
        </div>
      </section>

      {/* 5. Notifications */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Bell className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'notificationsSection')}
          </h2>
        </div>
        <p className="mt-1 text-xs text-ink-muted">
          Critical security alerts cannot be silently disabled.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm text-ink">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={inAppEnabled}
              onChange={(e) => setInAppEnabled(e.target.checked)}
            />
            In-App Notifications
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={emailEnabled}
              onChange={(e) => setEmailEnabled(e.target.checked)}
            />
            Email Notifications
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={receiptAlerts}
              onChange={(e) => setReceiptAlerts(e.target.checked)}
            />
            Receipt Alerts
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={reminderAlerts}
              onChange={(e) => setReminderAlerts(e.target.checked)}
            />
            Reminder Alerts
          </label>
        </div>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Quiet Hours Start (HH:mm)
            </label>
            <input
              type="text"
              value={quietHoursStart}
              onChange={(e) => setQuietHoursStart(e.target.value)}
              placeholder="22:00"
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Quiet Hours End (HH:mm)
            </label>
            <input
              type="text"
              value={quietHoursEnd}
              onChange={(e) => setQuietHoursEnd(e.target.value)}
              placeholder="07:00"
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted">
              Notification Language
            </label>
            <select
              value={notificationLanguage}
              onChange={(e) => setNotificationLanguage(e.target.value as LanguageCode)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l.toUpperCase()}
                </option>
              ))}
            </select>
          </div>
        </div>
        <button
          type="button"
          disabled={notificationsMutation.isPending}
          onClick={() => notificationsMutation.mutate()}
          className="mt-4 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
        >
          Save Notification Settings
        </button>
      </section>

      {/* 6. Security & Sessions */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Shield className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">
            {tSettings(user?.language, 'securitySection')}
          </h2>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Current password"
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
          />
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password"
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
          />
          <input
            type="password"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            placeholder="Confirm new password"
            className="rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-3">
          <button
            type="button"
            disabled={passwordMutation.isPending || !currentPassword || !newPassword}
            onClick={() => passwordMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            Change Password
          </button>
          <button
            type="button"
            onClick={() => logoutAllMutation.mutate()}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-primary-light/70"
          >
            Logout From All Devices
          </button>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-ink">Active Sessions ({sessions.length})</h3>
          <div className="mt-2 divide-y divide-emerald-900/10 rounded-xl border border-border">
            {sessions.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 p-3 text-xs">
                <div>
                  <p className="font-medium text-ink">
                    {s.deviceInfo || s.userAgent || 'Web Session'}
                    {s.isCurrent ? ' (Current)' : ''}
                  </p>
                  <p className="text-ink-muted">
                    IP: {s.ipAddress ?? '—'} · Last active: {new Date(s.lastUsedAt).toLocaleString()}
                  </p>
                </div>
                {!s.isCurrent && (
                  <button
                    type="button"
                    onClick={() => revokeSessionMutation.mutate(s.id)}
                    className="rounded-lg border border-red-200 px-2.5 py-1 text-red-700 hover:bg-red-50"
                  >
                    Revoke
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-ink">Recent Security Activity</h3>
          <div className="mt-2 divide-y divide-emerald-900/10 rounded-xl border border-border">
            {securityEvents.slice(0, 6).map((ev) => (
              <div key={ev.id} className="flex items-center justify-between p-3 text-xs">
                <span className="font-medium text-ink">{ev.eventType}</span>
                <span className="text-ink-muted">{new Date(ev.createdAt).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 7. Data Management */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Database className="h-5 w-5 text-primary" />
            <div>
              <h2 className="font-heading text-lg font-semibold text-ink">
                {tSettings(user?.language, 'dataSection')}
              </h2>
              <p className="text-xs text-ink-muted">
                Export PDF/JSON/ZIP, create encrypted backups, and restore safely.
              </p>
            </div>
          </div>
          <Link
            to="/settings/data-management"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover"
          >
            Open Data &amp; Backup
          </Link>
        </div>
      </section>

      {/* 8. Account Lifecycle */}
      <section className="rounded-2xl border border-red-200 bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <AlertTriangle className="h-5 w-5 text-red-600" />
          <h2 className="font-heading text-lg font-semibold text-red-700">
            {tSettings(user?.language, 'accountSection')}
          </h2>
        </div>

        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-xl border border-amber-200 p-4">
            <h3 className="text-sm font-semibold text-ink">Deactivate Account</h3>
            <p className="mt-1 text-xs text-ink-muted">
              Suspends login access and revokes all active sessions while retaining your records.
            </p>
            <input
              type="password"
              value={deactivatePassword}
              onChange={(e) => setDeactivatePassword(e.target.value)}
              placeholder="Current password"
              className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
            <button
              type="button"
              disabled={!deactivatePassword || deactivateMutation.isPending}
              onClick={() => deactivateMutation.mutate()}
              className="mt-3 rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Deactivate Account
            </button>
          </div>

          <div className="rounded-xl border border-red-200 p-4">
            <h3 className="text-sm font-semibold text-red-700">Permanently Delete Account</h3>
            <p className="mt-1 text-xs text-ink-muted">
              Deletes personal wallets, expenses, backups, and files while preserving shared group
              ledgers. Type <strong>DELETE MY ACCOUNT</strong> to confirm.
            </p>
            <input
              type="password"
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Current password"
              className="mt-3 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
            <input
              type="text"
              value={deletePhrase}
              onChange={(e) => setDeletePhrase(e.target.value)}
              placeholder="Type DELETE MY ACCOUNT"
              className="mt-2 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
            <button
              type="button"
              disabled={
                !deletePassword ||
                deletePhrase !== 'DELETE MY ACCOUNT' ||
                deleteMutation.isPending
              }
              onClick={() => deleteMutation.mutate()}
              className="mt-3 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
            >
              Delete Account Permanently
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
