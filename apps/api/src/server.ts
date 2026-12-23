import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startExportScheduler, stopExportScheduler } from './jobs/exportScheduler.js';
import { startReminderScheduler, stopReminderScheduler } from './jobs/reminderScheduler.js';
import { createApp } from './app.js';

async function bootstrap() {
  try {
    await connectDatabase();
  } catch (err) {
    logger.fatal(
      { err: err instanceof Error ? err.message : 'Database connection error' },
      'Failed to connect to MongoDB; exiting'
    );
    process.exit(1);
  }

  const app = createApp();
  const server = app.listen(env.API_PORT, () => {
    logger.info({ port: env.API_PORT, env: env.NODE_ENV }, 'HisabSetu API server listening');
    if (env.NODE_ENV !== 'test') {
      startReminderScheduler();
      startExportScheduler();
    }
  });

  function shutdown(signal: string) {
    logger.info({ signal }, 'Shutting down API server');
    stopReminderScheduler();
    stopExportScheduler();
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

void bootstrap();
