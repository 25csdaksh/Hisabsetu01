import { useState, type ChangeEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  Database,
  Download,
  FileArchive,
  FileJson,
  FileSpreadsheet,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { EXPORT_FORMATS, EXPORT_TYPES, type ExportFormat, type ExportType } from '@hisabsetu/constants';
import type { RestorePreviewDTO } from '@hisabsetu/shared';
import { dataManagementApi } from '@/services/dataManagementApi';

function formatBytes(bytes?: number): string {
  if (!bytes) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DataManagementPage() {
  const queryClient = useQueryClient();
  const [exportType, setExportType] = useState<ExportType>('all');
  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [restoreJson, setRestoreJson] = useState('');
  const [restorePreview, setRestorePreview] = useState<RestorePreviewDTO | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const handleDownload = async (
    id: string,
    action: () => Promise<{ status: string; fileName: string }>
  ) => {
    if (downloadingId) return;
    setDownloadingId(id);
    setErrorMessage(null);
    try {
      const outcome = await action();
      if (outcome.status === 'shared') {
        setStatusMessage(`Ready to save or share ${outcome.fileName}.`);
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloadingId(null);
    }
  };

  const exportsQuery = useQuery({
    queryKey: ['data-management', 'exports'],
    queryFn: () => dataManagementApi.listExports(1, 15),
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? [];
      return items.some((i) => i.status === 'queued' || i.status === 'processing') ? 2000 : false;
    },
  });

  const backupsQuery = useQuery({
    queryKey: ['data-management', 'backups'],
    queryFn: () => dataManagementApi.listBackups(1, 15),
  });

  const createExportMutation = useMutation({
    mutationFn: () =>
      dataManagementApi.createExport({
        exportType,
        format,
        filters: {
          startDate: startDate || undefined,
          endDate: endDate || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      }),
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Export job queued. It will appear ready for download shortly.');
      void queryClient.invalidateQueries({ queryKey: ['data-management', 'exports'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create export');
    },
  });

  const createBackupMutation = useMutation({
    mutationFn: () =>
      dataManagementApi.createBackup({ backupType: 'full_user_data', encrypt: true }),
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Account backup created and verified.');
      void queryClient.invalidateQueries({ queryKey: ['data-management', 'backups'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create backup');
    },
  });

  const verifyBackupMutation = useMutation({
    mutationFn: (backupId: string) => dataManagementApi.verifyBackup(backupId),
    onSuccess: (res) => {
      setErrorMessage(null);
      setStatusMessage(
        res.valid
          ? 'Backup integrity verified: SHA-256 checksum matches.'
          : 'Backup integrity check failed.'
      );
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Verification failed');
    },
  });

  const deleteBackupMutation = useMutation({
    mutationFn: (backupId: string) => dataManagementApi.deleteBackup(backupId),
    onSuccess: () => {
      setErrorMessage(null);
      setStatusMessage('Backup deleted.');
      void queryClient.invalidateQueries({ queryKey: ['data-management', 'backups'] });
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Delete failed');
    },
  });

  const previewRestoreMutation = useMutation({
    mutationFn: (json: string) => dataManagementApi.previewRestore(json),
    onSuccess: (preview) => {
      setErrorMessage(null);
      setRestorePreview(preview);
      setConfirmChecked(false);
    },
    onError: (err) => {
      setRestorePreview(null);
      setErrorMessage(err instanceof Error ? err.message : 'Invalid backup file');
    },
  });

  const confirmRestoreMutation = useMutation({
    mutationFn: (json: string) => dataManagementApi.confirmRestore(json),
    onSuccess: (res) => {
      setErrorMessage(null);
      setRestorePreview(null);
      setRestoreJson('');
      setConfirmChecked(false);
      setStatusMessage(
        `Restore complete: ${res.restored.wallets} wallets, ${res.restored.expenses} expenses, ${res.restored.transfers} transfers restored (${res.skippedDuplicates} duplicates skipped).`
      );
      void queryClient.invalidateQueries();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : 'Restore failed');
    },
  });

  const handleRestoreFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRestoreJson(text);
    previewRestoreMutation.mutate(text);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-heading text-2xl font-bold text-ink">Data Export &amp; Backup</h1>
          <p className="mt-1 text-sm text-ink-muted">
            Export your financial records, create encrypted account backups, and restore safely.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void exportsQuery.refetch();
            void backupsQuery.refetch();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-sm font-medium text-ink hover:bg-primary-light/70"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 rounded-xl border border-accent-blue/50 bg-primary-light px-4 py-3 text-sm text-ink">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {errorMessage}
        </div>
      )}

      {/* Export Section */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <FileSpreadsheet className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">Export Financial Data</h2>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Downloads expire automatically after 24 hours. Sensitive security tokens and passwords are
          never included.
        </p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-ink-muted">Dataset</label>
            <select
              value={exportType}
              onChange={(e) => setExportType(e.target.value as ExportType)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {EXPORT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted">Format</label>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as ExportFormat)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            >
              {EXPORT_FORMATS.filter((f) => f !== 'csv').map((f) => (
                <option key={f} value={f}>
                  {f.toUpperCase()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted">Start Date (Optional)</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-muted">End Date (Optional)</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-ink"
            />
          </div>
        </div>

        <div className="mt-4">
          <button
            type="button"
            disabled={createExportMutation.isPending}
            onClick={() => createExportMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {createExportMutation.isPending ? 'Preparing Export...' : 'Generate Export'}
          </button>
        </div>

        <div className="mt-6">
          <h3 className="text-sm font-semibold text-ink">Recent Exports</h3>
          <div className="mt-2 divide-y divide-emerald-900/10 rounded-xl border border-border">
            {(exportsQuery.data?.items ?? []).length === 0 ? (
              <p className="p-4 text-sm text-ink-muted">No exports created yet.</p>
            ) : (
              exportsQuery.data?.items.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
                >
                  <div className="flex items-center gap-3">
                    {job.format === 'zip' ? (
                      <FileArchive className="h-4 w-4 text-primary" />
                    ) : job.format === 'json' ? (
                      <FileJson className="h-4 w-4 text-primary" />
                    ) : (
                      <FileSpreadsheet className="h-4 w-4 text-primary" />
                    )}
                    <div>
                      <p className="font-medium text-ink">
                        {job.exportType.toUpperCase()} · {job.format.toUpperCase()}
                      </p>
                      <p className="text-xs text-ink-muted">
                        Status: <span className="font-medium">{job.status}</span> ·{' '}
                        {formatBytes(job.fileSize)} ·{' '}
                        {new Date(job.createdAt).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {job.status === 'completed' && (
                      <button
                        type="button"
                        disabled={downloadingId === job.id}
                        onClick={() =>
                          void handleDownload(job.id, () =>
                            dataManagementApi.downloadExport(job.id, job.fileName)
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-primary-light px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-light/80 disabled:opacity-50"
                      >
                        <Download className="h-3.5 w-3.5" />
                        {downloadingId === job.id ? 'Preparing…' : 'Download'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Backup Section */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2.5">
              <Database className="h-5 w-5 text-primary" />
              <h2 className="font-heading text-lg font-semibold text-ink">
                Personal Account Backups
              </h2>
            </div>
            <p className="mt-1 text-sm text-ink-muted">
              User backups capture your personal snapshot with SHA-256 verification (distinct from
              infrastructure-level MongoDB Atlas automated snapshots &amp; PITR).
            </p>
          </div>
          <button
            type="button"
            disabled={createBackupMutation.isPending}
            onClick={() => createBackupMutation.mutate()}
            className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4" />
            {createBackupMutation.isPending ? 'Creating Backup...' : 'Create Full Backup'}
          </button>
        </div>

        <div className="mt-4 divide-y divide-emerald-900/10 rounded-xl border border-border">
          {(backupsQuery.data?.items ?? []).length === 0 ? (
            <p className="p-4 text-sm text-ink-muted">No backups created yet.</p>
          ) : (
            backupsQuery.data?.items.map((b) => (
              <div
                key={b.id}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 text-sm"
              >
                <div>
                  <p className="font-medium text-ink">
                    {b.fileName ?? 'Account Backup'} ({b.encryptionVersion})
                  </p>
                  <p className="text-xs text-ink-muted">
                    {formatBytes(b.fileSize)} · Wallets: {b.counts?.wallets ?? 0}, Expenses:{' '}
                    {b.counts?.expenses ?? 0} · {new Date(b.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => verifyBackupMutation.mutate(b.id)}
                    className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink hover:bg-primary-light/70"
                  >
                    Verify
                  </button>
                  <button
                    type="button"
                    disabled={downloadingId === b.id}
                    onClick={() =>
                      void handleDownload(b.id, () =>
                        dataManagementApi.downloadBackup(b.id, b.fileName)
                      )
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-primary-light px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary-light/80 disabled:opacity-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                    {downloadingId === b.id ? 'Preparing…' : 'Download'}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteBackupMutation.mutate(b.id)}
                    className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                    title="Delete backup"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Safe Restore Section */}
      <section className="rounded-2xl border border-border bg-surface p-6 shadow-card">
        <div className="flex items-center gap-2.5">
          <Upload className="h-5 w-5 text-primary" />
          <h2 className="font-heading text-lg font-semibold text-ink">Safe Restore from Backup</h2>
        </div>
        <p className="mt-1 text-sm text-ink-muted">
          Upload a downloaded HisabSetu backup JSON to preview contents before confirming.
          Duplicate IDs are skipped safely and wallet balances are recalculated canonically.
        </p>

        <div className="mt-4">
          <input
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleRestoreFileChange(e)}
            className="block text-sm text-ink file:mr-4 file:rounded-xl file:border-0 file:bg-primary-light file:px-4 file:py-2 file:text-sm file:font-semibold file:text-primary hover:file:bg-primary-light/80"
          />
        </div>

        {restorePreview && (
          <div className="mt-4 rounded-xl border border-accent-blue/50 bg-primary-light/50 p-4 text-sm">
            <p className="font-semibold text-ink">
              Restore Preview (Schema v{restorePreview.schemaVersion})
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Wallets: {restorePreview.counts.wallets} ({restorePreview.conflicts.existingWallets}{' '}
              existing) · Expenses: {restorePreview.counts.expenses} (
              {restorePreview.conflicts.existingExpenses} existing) · Transfers:{' '}
              {restorePreview.counts.transfers}
            </p>
            {restorePreview.warnings.map((w, idx) => (
              <p key={idx} className="mt-2 text-xs text-amber-800">
                • {w}
              </p>
            ))}

            <label className="mt-3 flex items-center gap-2 text-xs font-medium text-ink">
              <input
                type="checkbox"
                checked={confirmChecked}
                onChange={(e) => setConfirmChecked(e.target.checked)}
              />
              I confirm restoring these records into my account.
            </label>

            <button
              type="button"
              disabled={!confirmChecked || confirmRestoreMutation.isPending}
              onClick={() => confirmRestoreMutation.mutate(restoreJson)}
              className="mt-3 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white dark:text-navy-deep hover:bg-primary-hover disabled:opacity-50"
            >
              {confirmRestoreMutation.isPending ? 'Restoring...' : 'Confirm Restore'}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
