import type {
  CurrencyCode,
  FirstDayOfWeek,
  LanguageCode,
  ThemePreference,
} from '@hisabsetu/constants';
import type { SettingsDTO, UserDTO, UserNotificationPreferences } from '@hisabsetu/shared';
import { apiRequest } from './apiClient';

export const settingsApi = {
  getSettings() {
    return apiRequest<SettingsDTO>('/settings');
  },

  updateProfile(payload: {
    fullName?: string;
    phoneNumber?: string | null;
    avatarUrl?: string | null;
    upiId?: string | null;
    upiDisplayName?: string | null;
  }) {
    return apiRequest<{ user: UserDTO }>('/settings/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  requestEmailChange(payload: { newEmail: string; currentPassword: string }) {
    return apiRequest<{ verificationEmailSent: boolean }>('/settings/email-change/request', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  verifyEmailChange(payload: { newEmail: string; otp: string }) {
    return apiRequest<{ user: UserDTO }>('/settings/email-change/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateAppearance(theme: ThemePreference) {
    return apiRequest<{ user: UserDTO }>('/settings/appearance', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    });
  },

  updateLocale(payload: {
    language?: LanguageCode;
    timezone?: string;
    dateFormat?: 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
    timeFormat?: '12h' | '24h';
    firstDayOfWeek?: FirstDayOfWeek;
  }) {
    return apiRequest<{ user: UserDTO }>('/settings/locale', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateCurrency(preferredCurrency: CurrencyCode) {
    return apiRequest<{ user: UserDTO }>('/settings/currency', {
      method: 'PATCH',
      body: JSON.stringify({ preferredCurrency }),
    });
  },

  updateNotifications(payload: Partial<UserNotificationPreferences>) {
    return apiRequest<{ notificationPreferences: UserNotificationPreferences }>(
      '/settings/notifications',
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  changePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }) {
    return apiRequest<{ revokedOtherSessions: number }>('/settings/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  revokeSession(sessionId: string) {
    return apiRequest<{ revoked: boolean }>(`/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  },

  logoutAll() {
    return apiRequest<{ revokedCount: number }>('/auth/logout-all', { method: 'POST' });
  },

  deactivateAccount(payload: { currentPassword: string; reason?: string }) {
    return apiRequest<{ deactivated: boolean }>('/settings/deactivate', {
      method: 'POST',
      body: JSON.stringify({ ...payload, confirmDeactivate: true }),
    });
  },

  deleteAccount(payload: { currentPassword: string; confirmPhrase: 'DELETE MY ACCOUNT' }) {
    return apiRequest<{ deleted: boolean }>('/settings/delete-account', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
