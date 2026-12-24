import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startExportScheduler, stopExportScheduler } from './jobs/exportScheduler.js';
import { startReminderScheduler, stopReminderScheduler } from './jobs/reminderScheduler.js';
import { terminateOcrWorkers } from './services/ocr.service.js';
import { createApp } from './app.js';

async function bootstrap() {
  let dbRetryTimer: NodeJS.Timeout | null = null;
  let schedulersStarted = false;

  const startSchedulersOnce = () => {
    if (schedulersStarted || env.NODE_ENV === 'test') return;
    schedulersStarted = true;
    startReminderScheduler();
    startExportScheduler();
  };

  try {
    await connectDatabase();
    startSchedulersOnce();
  } catch (err) {
    if (env.NODE_ENV === 'production') {
      logger.fatal(
        { err: err instanceof Error ? err.message : 'Database connection error' },
        'Failed to connect to MongoDB; exiting'
      );
      process.exit(1);
    }
    logger.warn(
      { err: err instanceof Error ? err.message : 'Database connection error' },
      'Initial MongoDB connection failed in development; starting server in degraded mode and retrying every 10s'
    );
    dbRetryTimer = setInterval(() => {
      void connectDatabase()
        .then(() => {
          if (dbRetryTimer) {
            clearInterval(dbRetryTimer);
            dbRetryTimer = null;
          }
          startSchedulersOnce();
        })
        .catch(() => undefined);
    }, 10_000);
    dbRetryTimer.unref();
  }

  const app = createApp();
  const server = app.listen(env.API_PORT, () => {
    logger.info({ port: env.API_PORT, env: env.NODE_ENV }, 'HisabSetu API server listening');
  });

  function shutdown(signal: string) {
    logger.info({ signal }, 'Shutting down API server');
    if (dbRetryTimer) clearInterval(dbRetryTimer);
    stopReminderScheduler();
    stopExportScheduler();
    server.close(async () => {
      await Promise.allSettled([terminateOcrWorkers(), disconnectDatabase()]);
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
