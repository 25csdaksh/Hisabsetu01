import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import {
  attachmentRoutes,
  transactionAttachmentRoutes,
} from './routes/attachment.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { categoryRoutes, transactionRoutes } from './routes/categoryAndTransaction.routes.js';
import { dashboardRoutes } from './routes/dashboard.routes.js';
import {
  deviceRoutes,
  notificationPreferenceRoutes,
  reminderRoutes,
} from './routes/deviceAndReminder.routes.js';
import { expenseRoutes } from './routes/expense.routes.js';
import { exportRoutes } from './routes/export.routes.js';
import { backupRoutes } from './routes/backup.routes.js';
import { groupRoutes } from './routes/group.routes.js';
import { invitationRoutes } from './routes/invitation.routes.js';
import { notificationRoutes } from './routes/notification.routes.js';
import { receiptRoutes } from './routes/receipt.routes.js';
import { reportRoutes } from './routes/report.routes.js';
import { settingsRoutes } from './routes/settings.routes.js';
import { walletRoutes } from './routes/wallet.routes.js';
import { walletTransferRoutes } from './routes/walletTransfer.routes.js';

export function createApp() {
  const app = express();

  const allowedOrigins = env.CORS_ORIGIN.split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o.length > 0 && o !== '*');

  const capacitorOrigins = new Set(['https://localhost', 'capacitor://localhost']);

  const isDevLocalhostOrigin = (origin: string) =>
    env.NODE_ENV !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);

  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.replace(/\/+$/, '');
        if (
          allowedOrigins.includes(normalized) ||
          capacitorOrigins.has(normalized) ||
          isDevLocalhostOrigin(normalized)
        ) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-Idempotency-Key', 'x-client-type'],
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());
  app.use(
    pinoHttp({
      logger,
      autoLogging: {
        ignore: (req) => req.url === '/api/v1/health',
      },
    })
  );

  const healthHandler = (_req: express.Request, res: express.Response) => {
    const dbConnected = mongoose.connection.readyState === 1;
    res.status(dbConnected ? 200 : 503).json({
      success: dbConnected,
      data: {
        service: 'hisabsetu-api',
        status: dbConnected ? 'ok' : 'degraded',
        database: dbConnected ? 'connected' : 'disconnected',
        timestamp: new Date().toISOString(),
      },
    });
  };

  app.get('/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  // Reject API requests cleanly with 503 if MongoDB is disconnected
  app.use('/api/v1', (req, res, next) => {
    if (req.path === '/health' || mongoose.connection.readyState === 1) {
      return next();
    }
    res.status(503).json({
      success: false,
      error: {
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database is temporarily unavailable. Please try again in a moment.',
      },
    });
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/wallets', walletRoutes);
  app.use('/api/v1/expenses', expenseRoutes);
  app.use('/api/v1/wallet-transfers', walletTransferRoutes);
  app.use('/api/v1/categories', categoryRoutes);
  app.use('/api/v1/transactions', transactionRoutes);
  app.use('/api/v1/dashboard', dashboardRoutes);
  app.use('/api/v1/reports', reportRoutes);
  app.use('/api/v1/groups', groupRoutes);
  app.use('/api/v1/invitations', invitationRoutes);
  app.use('/api/v1/receipts', receiptRoutes);
  app.use('/api/v1/attachments', attachmentRoutes);
  app.use('/api/v1/transactions', transactionAttachmentRoutes);
  app.use('/api/v1/notifications', notificationRoutes);
  app.use('/api/v1/devices', deviceRoutes);
  app.use('/api/v1/reminders', reminderRoutes);
  app.use('/api/v1/notification-preferences', notificationPreferenceRoutes);
  app.use('/api/v1/exports', exportRoutes);
  app.use('/api/v1/backups', backupRoutes);
  app.use('/api/v1/settings', settingsRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
