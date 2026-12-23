import { logger } from '../config/logger.js';
import { ExportJobModel } from '../models/ExportJob.js';
import { claimAndProcessNextExportJob } from '../services/export.service.js';
import { storageService } from '../services/storage.service.js';

const POLL_INTERVAL_MS = 10_000;
let timer: NodeJS.Timeout | null = null;
let running = false;

export async function runExportSchedulerTick(): Promise<void> {
  if (running) return;
  running = true;
  try {
    let processed = 0;
    while (processed < 5) {
      const didWork = await claimAndProcessNextExportJob('export-scheduler');
      if (!didWork) break;
      processed += 1;
    }

    // Mark expired completed exports and clean up files
    const expiredJobs = await ExportJobModel.find({
      status: 'completed',
      expiresAt: { $lte: new Date() },
    }).limit(20);

    for (const job of expiredJobs) {
      if (job.fileKey) {
        await storageService.deletePrivateFile(job.fileKey);
      }
      await ExportJobModel.updateOne(
        { _id: job._id },
        { $set: { status: 'expired', fileKey: undefined } }
      );
    }
  } catch (err) {
    logger.error(
      { err: err instanceof Error ? err.message : 'Export scheduler error' },
      'Export scheduler tick failed'
    );
  } finally {
    running = false;
  }
}

export function startExportScheduler(): void {
  if (timer) return;
  timer = setInterval(() => {
    void runExportSchedulerTick();
  }, POLL_INTERVAL_MS);
  timer.unref();
  logger.info('Export job scheduler started');
}

export function stopExportScheduler(): void {
  if (timer) {
    clearInterval(timer);
    timer = null;
    logger.info('Export job scheduler stopped');
  }
}
