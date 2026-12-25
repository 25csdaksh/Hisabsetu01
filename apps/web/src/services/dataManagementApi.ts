import type {
  BackupDTO,
  ExportJobDTO,
  RestoreConfirmResultDTO,
  RestorePreviewDTO,
} from '@hisabsetu/shared';
import type { ExportFormat, ExportType } from '@hisabsetu/constants';
import { API_BASE_URL, apiRequest, getAccessToken } from './apiClient';
import { saveAndShareBlob, type SaveShareOutcome } from './nativeFileService';
import { isNativeMobilePlatform } from './nativeTokenStorage';

async function downloadAuthenticatedBlob(
  path: string,
  fallbackName: string
): Promise<SaveShareOutcome> {
  const token = getAccessToken();
  const headers: Record<string, string> = {};
  if (isNativeMobilePlatform()) {
    headers['x-client-type'] = 'mobile';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    headers,
  });
  if (!res.ok) {
    throw new Error(`Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') ?? '';
  const match = /filename="([^"]+)"/i.exec(disposition);
  const fileName = match?.[1] ?? fallbackName;

  return saveAndShareBlob(blob, fileName);
}

export const dataManagementApi = {
  createExport(payload: {
    exportType: ExportType;
    format: ExportFormat;
    filters?: {
      startDate?: string;
      endDate?: string;
      timezone?: string;
      includeArchived?: boolean;
    };
    idempotencyKey?: string;
  }) {
    return apiRequest<ExportJobDTO>('/exports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listExports(page = 1, limit = 15) {
    return apiRequest<{ items: ExportJobDTO[]; total: number; page: number; limit: number }>(
      `/exports?page=${page}&limit=${limit}`
    );
  },

  cancelExport(exportId: string) {
    return apiRequest<ExportJobDTO>(`/exports/${exportId}/cancel`, { method: 'POST' });
  },

  downloadExport(exportId: string, fileName?: string) {
    return downloadAuthenticatedBlob(`/exports/${exportId}/download`, fileName ?? 'export.json');
  },

  createBackup(payload: { backupType?: 'manual' | 'full_user_data'; encrypt?: boolean }) {
    return apiRequest<BackupDTO>('/backups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listBackups(page = 1, limit = 15) {
    return apiRequest<{ items: BackupDTO[]; total: number; page: number; limit: number }>(
      `/backups?page=${page}&limit=${limit}`
    );
  },

  verifyBackup(backupId: string) {
    return apiRequest<{ valid: boolean; checksumMatch: boolean; fileExists: boolean }>(
      `/backups/${backupId}/verify`,
      { method: 'POST' }
    );
  },

  deleteBackup(backupId: string) {
    return apiRequest<{ deleted: boolean }>(`/backups/${backupId}`, { method: 'DELETE' });
  },

  downloadBackup(backupId: string, fileName?: string) {
    return downloadAuthenticatedBlob(
      `/backups/${backupId}/download`,
      fileName ?? 'hisabsetu-backup.json'
    );
  },

  previewRestore(backupJson: string) {
    return apiRequest<RestorePreviewDTO>('/backups/restore/preview', {
      method: 'POST',
      body: JSON.stringify({ backupJson }),
    });
  },

  confirmRestore(backupJson: string) {
    return apiRequest<RestoreConfirmResultDTO>('/backups/restore/confirm', {
      method: 'POST',
      body: JSON.stringify({ backupJson, confirmRestore: true }),
    });
  },
};
