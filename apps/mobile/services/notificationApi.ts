import type { NotificationChannel, ReminderType } from '@hisabsetu/constants';
import type {
  DeviceTokenDTO,
  NotificationDTO,
  PaginatedResponse,
  ReminderDTO,
  UserNotificationPreferences,
} from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

export const mobileNotificationApi = {
  list(page = 1, unreadOnly = false) {
    return mobileApiRequest<PaginatedResponse<NotificationDTO>>(
      `/notifications?page=${page}&limit=20${unreadOnly ? '&unreadOnly=true' : ''}`
    );
  },

  markAsRead(id: string) {
    return mobileApiRequest<{ notification: NotificationDTO }>(`/notifications/${id}/read`, {
      method: 'PATCH',
    });
  },

  markAllAsRead() {
    return mobileApiRequest<{ modifiedCount: number }>('/notifications/read-all', {
      method: 'PATCH',
    });
  },

  registerDeviceToken(payload: { token: string; platform: 'ios' | 'android' | 'web' }) {
    return mobileApiRequest<{ device: DeviceTokenDTO }>('/devices/push-token', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listReminders() {
    return mobileApiRequest<{ reminders: ReminderDTO[] }>('/reminders');
  },

  createReminder(payload: {
    title: string;
    reminderType: ReminderType;
    scheduledAt: string;
    timezone: string;
    channels: NotificationChannel[];
  }) {
    return mobileApiRequest<{ reminder: ReminderDTO }>('/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getPreferences() {
    return mobileApiRequest<{ preferences: UserNotificationPreferences }>('/notification-preferences');
  },

  updatePreferences(payload: Partial<UserNotificationPreferences>) {
    return mobileApiRequest<{ preferences: UserNotificationPreferences }>('/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },
};
