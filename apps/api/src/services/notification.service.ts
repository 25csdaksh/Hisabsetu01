import mongoose from 'mongoose';
import type { NotificationType } from '@hisabsetu/constants';
import type {
  NotificationDTO,
  PaginatedResponse,
  UserNotificationPreferences,
} from '@hisabsetu/shared';
import {
  NotificationModel,
  UserModel,
  UserProfileModel,
  type INotification,
} from '../models/index.js';
import { BadRequestError, NotFoundError } from '../utils/errors.js';
import { getZonedDateParts, validateTimeZone } from '../utils/timezone.js';
import { emailService } from './email.service.js';
import { pushService } from './push.service.js';

const NOTIFICATION_TTL_DAYS = 90;

function toNotificationDTO(n: INotification): NotificationDTO {
  return {
    id: n._id.toString(),
    userId: n.userId.toString(),
    type: n.type,
    title: n.title,
    message: n.message,
    isRead: n.isRead,
    actionUrl: n.actionUrl,
    priority: n.priority,
    channel: n.channel,
    metadata: n.metadata,
    readAt: n.readAt?.toISOString(),
    createdAt: n.createdAt.toISOString(),
  };
}

export function isWithinQuietHours(
  prefs: Pick<UserNotificationPreferences, 'quietHoursStart' | 'quietHoursEnd' | 'timezone'>,
  now: Date = new Date()
): boolean {
  if (!prefs.quietHoursStart || !prefs.quietHoursEnd) return false;
  const tz = validateTimeZone(prefs.timezone);
  const parts = getZonedDateParts(now, tz);
  const currentMin = parts.hour * 60 + parts.minute;
  const [sh, sm] = prefs.quietHoursStart.split(':').map(Number);
  const [eh, em] = prefs.quietHoursEnd.split(':').map(Number);
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;

  if (startMin <= endMin) {
    return currentMin >= startMin && currentMin <= endMin;
  }
  return currentMin >= startMin || currentMin <= endMin;
}

export const notificationService = {
  async getPreferences(userId: string): Promise<UserNotificationPreferences> {
    const profile = await UserProfileModel.findOne({ userId }).lean();
    const p = profile?.notificationPreferences;
    return {
      inAppEnabled: p?.inAppEnabled ?? true,
      pushEnabled: p?.pushEnabled ?? true,
      emailEnabled: p?.emailEnabled ?? true,
      expenseAlerts: p?.expenseAlerts ?? true,
      groupAlerts: p?.groupAlerts ?? true,
      settlementAlerts: p?.settlementAlerts ?? true,
      securityAlerts: true, // Security-critical alerts cannot be silently disabled
      receiptAlerts: p?.receiptAlerts ?? true,
      reminderAlerts: p?.reminderAlerts ?? true,
      quietHoursStart: p?.quietHoursStart,
      quietHoursEnd: p?.quietHoursEnd,
      timezone: profile?.timezone ?? 'Asia/Kolkata',
      notificationLanguage: p?.notificationLanguage ?? 'en',
    };
  },

  async updatePreferences(
    userId: string,
    input: Partial<UserNotificationPreferences>
  ): Promise<UserNotificationPreferences> {
    const update: Record<string, unknown> = {};
    if (input.inAppEnabled !== undefined) update['notificationPreferences.inAppEnabled'] = input.inAppEnabled;
    if (input.pushEnabled !== undefined) update['notificationPreferences.pushEnabled'] = input.pushEnabled;
    if (input.emailEnabled !== undefined) update['notificationPreferences.emailEnabled'] = input.emailEnabled;
    if (input.expenseAlerts !== undefined) update['notificationPreferences.expenseAlerts'] = input.expenseAlerts;
    if (input.groupAlerts !== undefined) update['notificationPreferences.groupAlerts'] = input.groupAlerts;
    if (input.settlementAlerts !== undefined) update['notificationPreferences.settlementAlerts'] = input.settlementAlerts;
    if (input.receiptAlerts !== undefined) update['notificationPreferences.receiptAlerts'] = input.receiptAlerts;
    if (input.reminderAlerts !== undefined) update['notificationPreferences.reminderAlerts'] = input.reminderAlerts;
    if (input.quietHoursStart !== undefined) {
      update['notificationPreferences.quietHoursStart'] = input.quietHoursStart ?? undefined;
    }
    if (input.quietHoursEnd !== undefined) {
      update['notificationPreferences.quietHoursEnd'] = input.quietHoursEnd ?? undefined;
    }
    if (input.notificationLanguage !== undefined) {
      update['notificationPreferences.notificationLanguage'] = input.notificationLanguage;
    }
    if (input.timezone !== undefined) {
      update.timezone = validateTimeZone(input.timezone);
    }

    await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set: update },
      { upsert: true, new: true }
    );
    return this.getPreferences(userId);
  },

  async notifyUser(params: {
    userId: string;
    type: NotificationType;
    title: string;
    message: string;
    actionUrl?: string;
    priority?: 'low' | 'normal' | 'high';
    metadata?: Record<string, unknown>;
    idempotencyKey?: string;
    sendPush?: boolean;
    sendEmail?: boolean;
  }): Promise<NotificationDTO | null> {
    const prefs = await this.getPreferences(params.userId);
    const isSecurity = params.type === 'security_alert';

    // Category preference gate (security alerts always bypass)
    if (!isSecurity) {
      if (
        (params.type === 'group_invitation' ||
          params.type === 'group_expense_added' ||
          params.type === 'group_member_updated') &&
        !prefs.groupAlerts
      ) {
        return null;
      }
      if (
        (params.type === 'group_settlement_recorded' ||
          params.type === 'group_settlement_reversed' ||
          params.type === 'settlement_request') &&
        !prefs.settlementAlerts
      ) {
        return null;
      }
      if (
        (params.type === 'receipt_processed' || params.type === 'receipt_failed') &&
        !prefs.receiptAlerts
      ) {
        return null;
      }
      if (params.type === 'reminder_due' && !prefs.reminderAlerts) {
        return null;
      }
    }

    if (params.idempotencyKey) {
      const existing = await NotificationModel.findOne({
        userId: params.userId,
        idempotencyKey: params.idempotencyKey,
      });
      if (existing) return toNotificationDTO(existing);
    }

    let createdDto: NotificationDTO | null = null;
    if (prefs.inAppEnabled || isSecurity) {
      const expiresAt = new Date(Date.now() + NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000);
      const doc = await NotificationModel.create({
        userId: params.userId,
        type: params.type,
        title: params.title.slice(0, 120),
        message: params.message.slice(0, 500),
        actionUrl: params.actionUrl,
        priority: params.priority ?? (isSecurity ? 'high' : 'normal'),
        channel: 'in_app',
        metadata: params.metadata,
        idempotencyKey: params.idempotencyKey,
        expiresAt,
      });
      createdDto = toNotificationDTO(doc);
    }

    const quiet = !isSecurity && isWithinQuietHours(prefs);

    if (params.sendPush !== false && prefs.pushEnabled && !quiet) {
      // Avoid exposing sensitive financial details on lock screens
      void pushService.sendPushToUser(params.userId, {
        title: params.title,
        body: isSecurity ? 'Security alert on your HisabSetu account' : params.message,
        data: { type: params.type, actionUrl: params.actionUrl },
      });
    }

    if (params.sendEmail && (prefs.emailEnabled || isSecurity)) {
      const user = await UserModel.findById(params.userId).select('email fullName').lean();
      if (user) {
        void emailService.sendEmail({
          toEmail: user.email,
          toName: user.fullName,
          subject: `HisabSetu — ${params.title}`,
          htmlContent: `<p>Hi ${user.fullName},</p><p>${params.message}</p>`,
          textContent: `Hi ${user.fullName},\n\n${params.message}`,
        });
      }
    }

    return createdDto;
  },

  async listNotifications(
    userId: string,
    query: { page: number; limit: number; type?: NotificationType; unreadOnly?: boolean }
  ): Promise<PaginatedResponse<NotificationDTO>> {
    const filter: Record<string, unknown> = { userId };
    if (query.type) filter.type = query.type;
    if (query.unreadOnly) filter.isRead = false;

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      NotificationModel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(query.limit),
      NotificationModel.countDocuments(filter),
    ]);

    return {
      items: items.map(toNotificationDTO),
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  },

  async getUnreadCount(userId: string): Promise<number> {
    return NotificationModel.countDocuments({ userId, isRead: false });
  },

  async markAsRead(userId: string, notificationId: string): Promise<NotificationDTO> {
    if (!mongoose.isValidObjectId(notificationId)) {
      throw new BadRequestError('Invalid notification ID');
    }
    const updated = await NotificationModel.findOneAndUpdate(
      { _id: notificationId, userId },
      { $set: { isRead: true, readAt: new Date() } },
      { new: true }
    );
    if (!updated) throw new NotFoundError('Notification not found');
    return toNotificationDTO(updated);
  },

  async markAllAsRead(userId: string): Promise<{ modifiedCount: number }> {
    const res = await NotificationModel.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true, readAt: new Date() } }
    );
    return { modifiedCount: res.modifiedCount };
  },

  async deleteNotification(userId: string, notificationId: string): Promise<void> {
    if (!mongoose.isValidObjectId(notificationId)) {
      throw new BadRequestError('Invalid notification ID');
    }
    const deleted = await NotificationModel.findOneAndDelete({ _id: notificationId, userId });
    if (!deleted) throw new NotFoundError('Notification not found');
  },

  async clearReadNotifications(userId: string): Promise<{ deletedCount: number }> {
    const res = await NotificationModel.deleteMany({ userId, isRead: true });
    return { deletedCount: res.deletedCount };
  },
};
