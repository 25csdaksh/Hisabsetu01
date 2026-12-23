# HisabSetu — Persistent Reminder Scheduler

- **Persistence**: Reminders create a persistent `NotificationJob` document in MongoDB (`notification_jobs`).
- **Atomic Claiming**: `runSchedulerTick()` (`apps/api/src/jobs/reminderScheduler.ts`) uses `findOneAndUpdate({ status: 'pending', scheduledAt: { $lte: now } }, { $set: { status: 'processing', lockedAt, lockedBy }, $inc: { attempts: 1 } })` so multiple concurrent workers cannot claim the same job.
- **Retries & Backoff**: Transient failures reschedule with exponential backoff (`2^attempts * 60s`) up to `maxAttempts` (3), after which the job and reminder transition to `failed`.
- **Delivery Guarantee**: At-least-once job execution combined with idempotent notification keys (`rem_trig_<reminderId>`). Note: In serverless/multi-region deployments where the Express process is ephemeral, an external cron trigger should invoke `runSchedulerTick()`.
