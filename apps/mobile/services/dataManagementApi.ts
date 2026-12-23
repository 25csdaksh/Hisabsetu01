import type { BackupDTO, ExportJobDTO } from '@hisabsetu/shared';
import type { ExportFormat, ExportType } from '@hisabsetu/constants';
import { mobileApiRequest } from './apiClient';

export const mobileDataManagementApi = {
  createExport(payload: { exportType: ExportType; format: ExportFormat }) {
    return mobileApiRequest<ExportJobDTO>('/exports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listExports() {
    return mobileApiRequest<{ items: ExportJobDTO[]; total: number }>('/exports?page=1&limit=10');
  },

  createBackup() {
    return mobileApiRequest<BackupDTO>('/backups', {
      method: 'POST',
      body: JSON.stringify({ backupType: 'full_user_data', encrypt: true }),
    });
  },

  listBackups() {
    return mobileApiRequest<{ items: BackupDTO[]; total: number }>('/backups?page=1&limit=10');
  },

  verifyBackup(backupId: string) {
    return mobileApiRequest<{ valid: boolean; checksumMatch: boolean; fileExists: boolean }>(
      `/backups/${backupId}/verify`,
      { method: 'POST' }
    );
  },

  deleteBackup(backupId: string) {
    return mobileApiRequest<{ deleted: boolean }>(`/backups/${backupId}`, { method: 'DELETE' });
  },
};
