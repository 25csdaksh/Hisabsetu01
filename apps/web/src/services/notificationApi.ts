import type { NotificationChannel, NotificationType, ReminderType } from '@hisabsetu/constants';
import type {
  NotificationDTO,
  PaginatedResponse,
  ReminderDTO,
  UserNotificationPreferences,
} from '@hisabsetu/shared';
import { apiRequest } from './apiClient';

export const notificationApi = {
  list(params: { page?: number; limit?: number; type?: NotificationType; unreadOnly?: boolean }) {
    const qs = new URLSearchParams();
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    if (params.type) qs.set('type', params.type);
    if (params.unreadOnly) qs.set('unreadOnly', 'true');
    return apiRequest<PaginatedResponse<NotificationDTO>>(`/notifications?${qs.toString()}`);
  },

  unreadCount() {
    return apiRequest<{ count: number }>('/notifications/unread-count');
  },

  markAsRead(id: string) {
    return apiRequest<{ notification: NotificationDTO }>(`/notifications/${id}/read`, {
      method: 'PATCH',
    });
  },

  markAllAsRead() {
    return apiRequest<{ modifiedCount: number }>('/notifications/read-all', { method: 'PATCH' });
  },

  deleteNotification(id: string) {
    return apiRequest<Record<string, never>>(`/notifications/${id}`, { method: 'DELETE' });
  },

  clearRead() {
    return apiRequest<{ deletedCount: number }>('/notifications/read', { method: 'DELETE' });
  },

  // Reminders
  listReminders() {
    return apiRequest<{ reminders: ReminderDTO[] }>('/reminders');
  },

  createReminder(payload: {
    title: string;
    description?: string;
    reminderType: ReminderType;
    scheduledAt: string;
    timezone: string;
    channels: NotificationChannel[];
  }) {
    return apiRequest<{ reminder: ReminderDTO }>('/reminders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelReminder(id: string) {
    return apiRequest<{ reminder: ReminderDTO }>(`/reminders/${id}/cancel`, { method: 'POST' });
  },

  completeReminder(id: string) {
    return apiRequest<{ reminder: ReminderDTO }>(`/reminders/${id}/complete`, { method: 'POST' });
  },

  deleteReminder(id: string) {
    return apiRequest<Record<string, never>>(`/reminders/${id}`, { method: 'DELETE' });
  },

  // Preferences
  getPreferences() {
    return apiRequest<{ preferences: UserNotificationPreferences }>('/notification-preferences');
  },

  updatePreferences(payload: Partial<UserNotificationPreferences>) {
    return apiRequest<{ preferences: UserNotificationPreferences }>('/notification-preferences', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  // Device Push Tokens
  registerPushToken(payload: {
    token: string;
    platform: 'ios' | 'android' | 'web';
    deviceId?: string;
  }) {
    return apiRequest<{ device: { id: string; platform: string; status: string } }>(
      '/devices/push-token',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  revokePushDevice(deviceId: string) {
    return apiRequest<Record<string, never>>(`/devices/${deviceId}`, {
      method: 'DELETE',
    });
  },
};
