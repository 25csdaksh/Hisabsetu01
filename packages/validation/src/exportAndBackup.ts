import { z } from 'zod';
import { EXPORT_FORMATS, EXPORT_STATUSES, EXPORT_TYPES, BACKUP_STATUSES } from '@hisabsetu/constants';

export const exportFiltersSchema = z
  .object({
    startDate: z.string().trim().optional(),
    endDate: z.string().trim().optional(),
    timezone: z.string().trim().max(60).optional(),
    walletId: z.string().trim().max(64).optional(),
    groupId: z.string().trim().max(64).optional(),
    category: z.string().trim().max(60).optional(),
    includeArchived: z.boolean().optional(),
  })
  .optional();

export const createExportSchema = z.object({
  exportType: z.enum(EXPORT_TYPES).default('all'),
  format: z.enum(EXPORT_FORMATS).default('json'),
  filters: exportFiltersSchema,
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export const exportListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(EXPORT_STATUSES).optional(),
  format: z.enum(EXPORT_FORMATS).optional(),
});

export const createBackupSchema = z.object({
  backupType: z.enum(['manual', 'full_user_data']).default('full_user_data'),
  encrypt: z.boolean().default(true),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

export const backupListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  status: z.enum(BACKUP_STATUSES).optional(),
});

export const restorePayloadSchema = z.object({
  backupJson: z.string().min(2).max(25 * 1024 * 1024),
  expectedChecksum: z.string().trim().max(128).optional(),
});

export const restoreConfirmSchema = restorePayloadSchema.extend({
  confirmRestore: z.literal(true, {
    errorMap: () => ({ message: 'Explicit confirmation is required to restore a backup' }),
  }),
});
