import type { Request, Response } from 'express';
import { clearRefreshCookie } from './auth.controller.js';
import { notificationService } from '../services/notification.service.js';
import { settingsService } from '../services/settings.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.headers['user-agent'],
  };
}

export const settingsController = {
  getSettings: asyncHandler(async (req: Request, res: Response) => {
    const data = await settingsService.getSettings(req.auth!.userId, req.auth!.sessionId);
    res.json({ success: true, data });
  }),

  updateProfile: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.updateProfile(req.auth!.userId, req.body);
    res.json({ success: true, data: { user } });
  }),

  requestEmailChange: asyncHandler(async (req: Request, res: Response) => {
    const result = await settingsService.requestEmailChange(
      req.auth!.userId,
      req.body,
      getRequestMeta(req)
    );
    res.json({ success: true, data: result });
  }),

  verifyEmailChange: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.verifyEmailChange(
      req.auth!.userId,
      req.body,
      req.auth!.sessionId,
      getRequestMeta(req)
    );
    res.json({ success: true, data: { user } });
  }),

  updateAppearance: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.updateAppearance(req.auth!.userId, req.body);
    res.json({ success: true, data: { user } });
  }),

  updateLocale: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.updateLocale(req.auth!.userId, req.body);
    res.json({ success: true, data: { user } });
  }),

  updateCurrency: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.updateCurrency(req.auth!.userId, req.body);
    res.json({ success: true, data: { user } });
  }),

  updatePreferences: asyncHandler(async (req: Request, res: Response) => {
    const user = await settingsService.updatePreferences(req.auth!.userId, req.body);
    res.json({ success: true, data: { user } });
  }),

  updateNotifications: asyncHandler(async (req: Request, res: Response) => {
    const preferences = await notificationService.updatePreferences(req.auth!.userId, req.body);
    res.json({ success: true, data: { notificationPreferences: preferences } });
  }),

  changePassword: asyncHandler(async (req: Request, res: Response) => {
    const result = await settingsService.changePassword(
      req.auth!.userId,
      req.body,
      req.auth!.sessionId,
      getRequestMeta(req)
    );
    res.json({ success: true, data: result });
  }),

  deactivateAccount: asyncHandler(async (req: Request, res: Response) => {
    const result = await settingsService.deactivateAccount(
      req.auth!.userId,
      req.body,
      getRequestMeta(req)
    );
    clearRefreshCookie(res);
    res.json({ success: true, data: result });
  }),

  deleteAccount: asyncHandler(async (req: Request, res: Response) => {
    const result = await settingsService.deleteAccount(
      req.auth!.userId,
      req.body,
      getRequestMeta(req)
    );
    clearRefreshCookie(res);
    res.json({ success: true, data: result });
  }),
};
