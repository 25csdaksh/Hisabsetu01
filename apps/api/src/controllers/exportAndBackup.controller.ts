import type { Request, Response } from 'express';
import { backupService } from '../services/backup.service.js';
import { exportService } from '../services/export.service.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const exportController = {
  create: asyncHandler(async (req: Request, res: Response) => {
    const job = await exportService.createExportJob(req.auth!.userId, req.body);
    res.status(202).json({ success: true, data: job });
  }),

  list: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      status?: string;
      format?: string;
    };
    const result = await exportService.listExportJobs(req.auth!.userId, query);
    res.json({ success: true, data: result });
  }),

  getOne: asyncHandler(async (req: Request, res: Response) => {
    const job = await exportService.getExportJob(req.auth!.userId, String(req.params.exportId));
    res.json({ success: true, data: job });
  }),

  cancel: asyncHandler(async (req: Request, res: Response) => {
    const job = await exportService.cancelExportJob(req.auth!.userId, String(req.params.exportId));
    res.json({ success: true, data: job });
  }),

  download: asyncHandler(async (req: Request, res: Response) => {
    const file = await exportService.getExportDownloadBuffer(
      req.auth!.userId,
      String(req.params.exportId)
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    if (file.checksum) {
      res.setHeader('X-Content-SHA256', file.checksum);
    }
    res.send(file.buffer);
  }),
};

export const backupController = {
  create: asyncHandler(async (req: Request, res: Response) => {
    const backup = await backupService.createBackup(req.auth!.userId, req.body);
    res.status(201).json({ success: true, data: backup });
  }),

  list: asyncHandler(async (req: Request, res: Response) => {
    const query = req.query as unknown as {
      page: number;
      limit: number;
      status?: string;
    };
    const result = await backupService.listBackups(req.auth!.userId, query);
    res.json({ success: true, data: result });
  }),

  getOne: asyncHandler(async (req: Request, res: Response) => {
    const backup = await backupService.getBackup(req.auth!.userId, String(req.params.backupId));
    res.json({ success: true, data: backup });
  }),

  verify: asyncHandler(async (req: Request, res: Response) => {
    const result = await backupService.verifyBackupIntegrity(
      req.auth!.userId,
      String(req.params.backupId)
    );
    res.json({ success: true, data: result });
  }),

  download: asyncHandler(async (req: Request, res: Response) => {
    const file = await backupService.downloadBackup(
      req.auth!.userId,
      String(req.params.backupId)
    );
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    if (file.checksum) {
      res.setHeader('X-Content-SHA256', file.checksum);
    }
    res.send(file.buffer);
  }),

  remove: asyncHandler(async (req: Request, res: Response) => {
    await backupService.deleteBackup(req.auth!.userId, String(req.params.backupId));
    res.json({ success: true, data: { deleted: true } });
  }),

  previewRestore: asyncHandler(async (req: Request, res: Response) => {
    const preview = await backupService.previewRestore(
      req.auth!.userId,
      req.body.backupJson,
      req.body.expectedChecksum
    );
    res.json({ success: true, data: preview });
  }),

  confirmRestore: asyncHandler(async (req: Request, res: Response) => {
    const result = await backupService.confirmRestore(
      req.auth!.userId,
      req.body.backupJson,
      req.body.expectedChecksum
    );
    res.json({ success: true, data: result });
  }),
};
