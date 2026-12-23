import { z } from 'zod';
import {
  NOTIFICATION_CHANNELS,
  NOTIFICATION_TYPES,
  REMINDER_TYPES,
  SUPPORTED_LANGUAGES,
} from '@hisabsetu/constants';

export const notificationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  type: z.enum(NOTIFICATION_TYPES).optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const registerDeviceTokenSchema = z.object({
  token: z.string().trim().min(10, 'Push token is required').max(300),
  platform: z.enum(['ios', 'android', 'web']),
  deviceId: z.string().trim().max(120).optional(),
});

export const createReminderSchema = z.object({
  title: z.string().trim().min(1, 'Reminder title is required').max(120),
  description: z.string().trim().max(500).optional(),
  reminderType: z.enum(REMINDER_TYPES).default('personal'),
  scheduledAt: z.string().min(1, 'Scheduled date/time is required'),
  timezone: z.string().trim().min(1).max(80).default('Asia/Kolkata'),
  channels: z.array(z.enum(NOTIFICATION_CHANNELS)).min(1).default(['in_app']),
});

export const updateReminderSchema = createReminderSchema.partial();

export const updateNotificationPreferencesSchema = z.object({
  inAppEnabled: z.boolean().optional(),
  pushEnabled: z.boolean().optional(),
  emailEnabled: z.boolean().optional(),
  expenseAlerts: z.boolean().optional(),
  groupAlerts: z.boolean().optional(),
  settlementAlerts: z.boolean().optional(),
  receiptAlerts: z.boolean().optional(),
  reminderAlerts: z.boolean().optional(),
  quietHoursStart: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
    .optional()
    .nullable(),
  quietHoursEnd: z
    .string()
    .regex(/^\d{2}:\d{2}$/, 'Use HH:MM format')
    .optional()
    .nullable(),
  timezone: z.string().trim().max(80).optional(),
  notificationLanguage: z.enum(SUPPORTED_LANGUAGES).optional(),
});
