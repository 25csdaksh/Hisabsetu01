import type { Request, Response } from 'express';
import { notificationService } from '../services/notification.service.js';
import { pushService } from '../services/push.service.js';
import { reminderService } from '../services/reminder.service.js';
import { UnauthorizedError } from '../utils/errors.js';

function getUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export const notificationController = {
  async list(req: Request, res: Response) {
    const q = (
      req as Request & {
        validatedQuery?: Parameters<typeof notificationService.listNotifications>[1];
      }
    ).validatedQuery!;
    const result = await notificationService.listNotifications(getUserId(req), q);
    res.status(200).json({ success: true, data: result });
  },

  async unreadCount(req: Request, res: Response) {
    const count = await notificationService.getUnreadCount(getUserId(req));
    res.status(200).json({ success: true, data: { count } });
  },

  async markAsRead(req: Request, res: Response) {
    const notification = await notificationService.markAsRead(
      getUserId(req),
      String(req.params.notificationId)
    );
    res.status(200).json({ success: true, message: 'Marked as read', data: { notification } });
  },

  async markAllAsRead(req: Request, res: Response) {
    const result = await notificationService.markAllAsRead(getUserId(req));
    res.status(200).json({ success: true, message: 'All notifications marked as read', data: result });
  },

  async remove(req: Request, res: Response) {
    await notificationService.deleteNotification(
      getUserId(req),
      String(req.params.notificationId)
    );
    res.status(200).json({ success: true, message: 'Notification deleted', data: {} });
  },

  async clearRead(req: Request, res: Response) {
    const result = await notificationService.clearReadNotifications(getUserId(req));
    res.status(200).json({ success: true, message: 'Read notifications cleared', data: result });
  },

  async getPreferences(req: Request, res: Response) {
    const preferences = await notificationService.getPreferences(getUserId(req));
    res.status(200).json({ success: true, data: { preferences } });
  },

  async updatePreferences(req: Request, res: Response) {
    const preferences = await notificationService.updatePreferences(getUserId(req), req.body);
    res.status(200).json({ success: true, message: 'Preferences updated', data: { preferences } });
  },
};

export const deviceController = {
  async registerToken(req: Request, res: Response) {
    const device = await pushService.registerDeviceToken(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Device token registered', data: { device } });
  },

  async list(req: Request, res: Response) {
    const devices = await pushService.listDevices(getUserId(req));
    res.status(200).json({ success: true, data: { devices } });
  },

  async remove(req: Request, res: Response) {
    await pushService.revokeDevice(getUserId(req), String(req.params.deviceId));
    res.status(200).json({ success: true, message: 'Device token removed', data: {} });
  },
};

export const reminderController = {
  async create(req: Request, res: Response) {
    const reminder = await reminderService.createReminder(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Reminder created', data: { reminder } });
  },

  async list(req: Request, res: Response) {
    const reminders = await reminderService.listReminders(getUserId(req));
    res.status(200).json({ success: true, data: { reminders } });
  },

  async getById(req: Request, res: Response) {
    const reminder = await reminderService.getReminder(
      getUserId(req),
      String(req.params.reminderId)
    );
    res.status(200).json({ success: true, data: { reminder } });
  },

  async update(req: Request, res: Response) {
    const reminder = await reminderService.updateReminder(
      getUserId(req),
      String(req.params.reminderId),
      req.body
    );
    res.status(200).json({ success: true, message: 'Reminder updated', data: { reminder } });
  },

  async cancel(req: Request, res: Response) {
    const reminder = await reminderService.cancelReminder(
      getUserId(req),
      String(req.params.reminderId)
    );
    res.status(200).json({ success: true, message: 'Reminder cancelled', data: { reminder } });
  },

  async complete(req: Request, res: Response) {
    const reminder = await reminderService.completeReminder(
      getUserId(req),
      String(req.params.reminderId)
    );
    res.status(200).json({ success: true, message: 'Reminder completed', data: { reminder } });
  },

  async remove(req: Request, res: Response) {
    await reminderService.deleteReminder(getUserId(req), String(req.params.reminderId));
    res.status(200).json({ success: true, message: 'Reminder deleted', data: {} });
  },
};
