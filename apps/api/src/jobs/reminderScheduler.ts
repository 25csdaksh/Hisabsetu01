import { logger } from '../config/logger.js';
import { NotificationJobModel, ReminderModel } from '../models/index.js';
import { notificationService } from '../services/notification.service.js';

let intervalHandle: ReturnType<typeof setInterval> | null = null;

/**
 * Claims and processes due persistent NotificationJobs atomically.
 * Safe against concurrent workers via MongoDB findOneAndUpdate.
 */
export async function runSchedulerTick(
  workerId = `worker_${process.pid}`,
  now: Date = new Date()
): Promise<{ claimed: number; completed: number; failed: number }> {
  let claimed = 0;
  let completed = 0;
  let failed = 0;

  while (claimed < 20) {
    const job = await NotificationJobModel.findOneAndUpdate(
      {
        status: 'pending',
        scheduledAt: { $lte: now },
      },
      {
        $set: {
          status: 'processing',
          lockedAt: now,
          lockedBy: workerId,
        },
        $inc: { attempts: 1 },
      },
      {
        sort: { scheduledAt: 1 },
        new: true,
      }
    );

    if (!job) break;
    claimed++;

    try {
      if (job.jobType === 'reminder_trigger' && job.referenceId) {
        const reminder = await ReminderModel.findById(job.referenceId);
        if (reminder && reminder.status === 'scheduled') {
          const channels = reminder.channels ?? ['in_app'];
          await notificationService.notifyUser({
            userId: reminder.userId.toString(),
            type: 'reminder_due',
            title: `Reminder: ${reminder.title}`,
            message: reminder.description || 'You have a scheduled reminder due.',
            actionUrl: '/notifications',
            idempotencyKey: `rem_trig_${reminder._id.toString()}`,
            sendPush: channels.includes('push'),
            sendEmail: channels.includes('email'),
          });

          reminder.status = 'completed';
          reminder.lastTriggeredAt = now;
          await reminder.save();
        }
      }

      job.status = 'completed';
      job.completedAt = now;
      await job.save();
      completed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Job execution error';
      job.lastError = msg;
      if (job.attempts >= job.maxAttempts) {
        job.status = 'failed';
        if (job.referenceId) {
          await ReminderModel.updateOne(
            { _id: job.referenceId, status: 'scheduled' },
            { $set: { status: 'failed' } }
          );
        }
        failed++;
      } else {
        // Exponential backoff retry
        const backoffMs = 2 ** job.attempts * 60 * 1000;
        job.status = 'pending';
        job.scheduledAt = new Date(now.getTime() + backoffMs);
      }
      await job.save();
    }
  }

  return { claimed, completed, failed };
}

export function startReminderScheduler(intervalMs = 60_000): void {
  if (intervalHandle) return;
  intervalHandle = setInterval(() => {
    void runSchedulerTick().catch((err) => {
      logger.error({ err: err instanceof Error ? err.message : 'Scheduler error' }, 'Scheduler tick failed');
    });
  }, intervalMs);
  intervalHandle.unref();
}

export function stopReminderScheduler(): void {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
