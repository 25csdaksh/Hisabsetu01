import type { CurrencyCode, LanguageCode, ThemePreference } from '@hisabsetu/constants';
import type { SettingsDTO, UserDTO, UserNotificationPreferences } from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

export const mobileSettingsApi = {
  getSettings() {
    return mobileApiRequest<SettingsDTO>('/settings');
  },

  updateProfile(payload: { fullName?: string; phoneNumber?: string | null }) {
    return mobileApiRequest<{ user: UserDTO }>('/settings/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateAppearance(theme: ThemePreference) {
    return mobileApiRequest<{ user: UserDTO }>('/settings/appearance', {
      method: 'PATCH',
      body: JSON.stringify({ theme }),
    });
  },

  updateLocale(payload: { language?: LanguageCode; timezone?: string }) {
    return mobileApiRequest<{ user: UserDTO }>('/settings/locale', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  updateCurrency(preferredCurrency: CurrencyCode) {
    return mobileApiRequest<{ user: UserDTO }>('/settings/currency', {
      method: 'PATCH',
      body: JSON.stringify({ preferredCurrency }),
    });
  },

  updateNotifications(payload: Partial<UserNotificationPreferences>) {
    return mobileApiRequest<{ notificationPreferences: UserNotificationPreferences }>(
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
    return mobileApiRequest<{ revokedOtherSessions: number }>('/settings/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  revokeSession(sessionId: string) {
    return mobileApiRequest<{ revoked: boolean }>(`/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  },

  logoutAll() {
    return mobileApiRequest<{ revokedCount: number }>('/auth/logout-all', { method: 'POST' });
  },

  deactivateAccount(currentPassword: string) {
    return mobileApiRequest<{ deactivated: boolean }>('/settings/deactivate', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, confirmDeactivate: true }),
    });
  },
};
