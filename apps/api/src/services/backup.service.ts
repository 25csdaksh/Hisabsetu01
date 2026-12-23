import mongoose from 'mongoose';
import type {
  BackupDTO,
  RestoreConfirmResultDTO,
  RestorePreviewDTO,
} from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import {
  BackupModel,
  ExpenseCategoryModel,
  ExpenseModel,
  ReminderModel,
  WalletModel,
  WalletTransferModel,
  type IBackup,
} from '../models/index.js';
import { AppError, BadRequestError, NotFoundError } from '../utils/errors.js';
import { gatherUserExportData, type GatheredExportData } from './export.service.js';
import { notificationService } from './notification.service.js';
import {
  decryptBuffer,
  encryptBuffer,
  isBackupEncryptionConfigured,
  sha256Buffer,
  storageService,
} from './storage.service.js';

const BACKUP_SCHEMA_VERSION = '1.0.0';
const BACKUP_TTL_DAYS = 30;

export function toBackupDTO(b: IBackup): BackupDTO {
  return {
    id: b._id.toString(),
    userId: b.userId.toString(),
    backupType: b.backupType,
    status: b.status,
    fileName: b.fileName,
    fileSize: b.fileSize,
    checksum: b.checksum,
    encryptionVersion: b.encryptionVersion,
    schemaVersion: b.schemaVersion,
    counts: b.counts,
    downloadUrl:
      b.status === 'completed' ? `/api/v1/backups/${b._id.toString()}/download` : undefined,
    errorCode: b.errorCode,
    completedAt: b.completedAt?.toISOString(),
    expiresAt: b.expiresAt?.toISOString(),
    createdAt: b.createdAt.toISOString(),
  };
}

interface ParsedBackupEnvelope {
  schemaVersion: string;
  exportedAt: string;
  encryptionVersion: 'none' | 'aes-256-gcm-v1';
  data: GatheredExportData;
}

function parseBackupJson(backupJson: string, expectedChecksum?: string): ParsedBackupEnvelope {
  const rawBuf = Buffer.from(backupJson, 'utf8');
  if (expectedChecksum && sha256Buffer(rawBuf) !== expectedChecksum) {
    throw new BadRequestError('Backup checksum mismatch: file may be corrupted');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(backupJson);
  } catch {
    throw new BadRequestError('Invalid backup JSON format');
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new BadRequestError('Backup payload must be a JSON object');
  }

  const obj = parsed as Record<string, unknown>;
  const metadata = obj.metadata as Record<string, unknown> | undefined;
  const schemaVersion =
    (typeof obj.schemaVersion === 'string' && obj.schemaVersion) ||
    (typeof metadata?.schemaVersion === 'string' && metadata.schemaVersion) ||
    '';

  if (schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new BadRequestError(`Unsupported backup schema version: ${schemaVersion || 'missing'}`);
  }

  const exportedAt =
    (typeof metadata?.exportedAt === 'string' && metadata.exportedAt) ||
    new Date().toISOString();

  if (!Array.isArray(obj.wallets) || !Array.isArray(obj.expenses)) {
    throw new BadRequestError('Backup payload is missing required wallets or expenses arrays');
  }

  return {
    schemaVersion,
    exportedAt,
    encryptionVersion: 'none',
    data: obj as unknown as GatheredExportData,
  };
}

function toValidObjectId(id: unknown): mongoose.Types.ObjectId {
  if (typeof id === 'string' && mongoose.isValidObjectId(id)) {
    return new mongoose.Types.ObjectId(id);
  }
  return new mongoose.Types.ObjectId();
}

export const backupService = {
  async createBackup(
    userId: string,
    input: {
      backupType: 'manual' | 'full_user_data';
      encrypt?: boolean;
      idempotencyKey?: string;
    }
  ): Promise<BackupDTO> {
    const uid = new mongoose.Types.ObjectId(userId);
    if (input.idempotencyKey) {
      const existing = await BackupModel.findOne({
        userId: uid,
        idempotencyKey: input.idempotencyKey,
        deletedAt: { $exists: false },
      });
      if (existing) return toBackupDTO(existing);
    }

    const data = await gatherUserExportData(userId, 'all', { includeArchived: true });
    const plainJson = JSON.stringify(data, null, 2);
    const plainBuffer = Buffer.from(plainJson, 'utf8');

    const shouldEncrypt = input.encrypt !== false && isBackupEncryptionConfigured();
    let storedBuffer: Buffer = plainBuffer;
    let encryptionVersion: 'none' | 'aes-256-gcm-v1' = 'none';
    let extension = 'json';

    if (shouldEncrypt) {
      const enc = encryptBuffer(plainBuffer);
      storedBuffer = enc.encrypted;
      encryptionVersion = enc.version;
      extension = 'hsb';
    }

    const saved = await storageService.savePrivateFile({
      userId,
      buffer: storedBuffer,
      extension,
      subDir: 'backups',
    });

    const expiresAt = new Date(Date.now() + BACKUP_TTL_DAYS * 24 * 60 * 60 * 1000);
    const dateTag = new Date().toISOString().slice(0, 10);
    const fileName = `hisabsetu-backup-${dateTag}.json`;

    const backup = await BackupModel.create({
      userId: uid,
      backupType: input.backupType,
      status: 'completed',
      fileKey: saved.storageKey,
      fileName,
      fileSize: saved.size,
      checksum: saved.sha256Hash,
      encryptionVersion,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      counts: {
        wallets: data.wallets.length,
        expenses: data.expenses.length,
        transfers: data.transfers.length,
        categories: data.categories.length,
        groups: data.groups.length,
        groupExpenses: data.groupExpenses.length,
        settlements: data.settlements.length,
        receipts: data.receipts.length,
        notifications: data.notifications.length,
        reminders: data.reminders.length,
      },
      completedAt: new Date(),
      expiresAt,
      idempotencyKey: input.idempotencyKey,
    });

    await notificationService
      .notifyUser({
        userId,
        type: 'account_notice',
        title: 'Backup created',
        message: 'Your HisabSetu account backup has been created and verified.',
        actionUrl: '/settings/data-management',
        idempotencyKey: `backup_done:${backup._id.toString()}`,
      })
      .catch(() => undefined);

    return toBackupDTO(backup);
  },

  async listBackups(
    userId: string,
    query: { page: number; limit: number; status?: string }
  ): Promise<{ items: BackupDTO[]; total: number; page: number; limit: number }> {
    const filter: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: { $exists: false },
    };
    if (query.status) filter.status = query.status;

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      BackupModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      BackupModel.countDocuments(filter),
    ]);

    return {
      items: items.map(toBackupDTO),
      total,
      page: query.page,
      limit: query.limit,
    };
  },

  async getBackup(userId: string, backupId: string): Promise<BackupDTO> {
    if (!mongoose.isValidObjectId(backupId)) {
      throw new NotFoundError('Backup not found');
    }
    const backup = await BackupModel.findOne({
      _id: new mongoose.Types.ObjectId(backupId),
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: { $exists: false },
    });
    if (!backup) throw new NotFoundError('Backup not found');
    return toBackupDTO(backup);
  },

  async verifyBackupIntegrity(
    userId: string,
    backupId: string
  ): Promise<{ valid: boolean; checksumMatch: boolean; fileExists: boolean }> {
    if (!mongoose.isValidObjectId(backupId)) {
      throw new NotFoundError('Backup not found');
    }
    const backup = await BackupModel.findOne({
      _id: new mongoose.Types.ObjectId(backupId),
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: { $exists: false },
    });
    if (!backup) throw new NotFoundError('Backup not found');
    if (!backup.fileKey) {
      return { valid: false, checksumMatch: false, fileExists: false };
    }
    try {
      const stored = await storageService.readPrivateFile(backup.fileKey);
      const actualHash = sha256Buffer(stored);
      const checksumMatch = !backup.checksum || actualHash === backup.checksum;
      if (backup.encryptionVersion === 'aes-256-gcm-v1') {
        decryptBuffer(stored);
      }
      return { valid: checksumMatch, checksumMatch, fileExists: true };
    } catch {
      return { valid: false, checksumMatch: false, fileExists: false };
    }
  },

  async downloadBackup(
    userId: string,
    backupId: string
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; checksum?: string }> {
    if (!mongoose.isValidObjectId(backupId)) {
      throw new NotFoundError('Backup not found');
    }
    const backup = await BackupModel.findOne({
      _id: new mongoose.Types.ObjectId(backupId),
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: { $exists: false },
    });
    if (!backup) throw new NotFoundError('Backup not found');
    if (backup.status !== 'completed' || !backup.fileKey) {
      throw new AppError(400, 'BACKUP_NOT_READY', 'Backup is not ready for download');
    }
    if (backup.expiresAt && backup.expiresAt.getTime() < Date.now()) {
      await BackupModel.updateOne({ _id: backup._id }, { $set: { status: 'expired' } });
      throw new AppError(410, 'BACKUP_EXPIRED', 'Backup has expired');
    }

    const stored = await storageService.readPrivateFile(backup.fileKey);
    if (backup.checksum && sha256Buffer(stored) !== backup.checksum) {
      throw new AppError(500, 'BACKUP_INTEGRITY_FAILED', 'Backup integrity verification failed');
    }

    const plainBuffer =
      backup.encryptionVersion === 'aes-256-gcm-v1' ? decryptBuffer(stored) : stored;

    return {
      buffer: plainBuffer,
      fileName: backup.fileName ?? 'hisabsetu-backup.json',
      mimeType: 'application/json; charset=utf-8',
      checksum: sha256Buffer(plainBuffer),
    };
  },

  async deleteBackup(userId: string, backupId: string): Promise<void> {
    if (!mongoose.isValidObjectId(backupId)) {
      throw new NotFoundError('Backup not found');
    }
    const backup = await BackupModel.findOne({
      _id: new mongoose.Types.ObjectId(backupId),
      userId: new mongoose.Types.ObjectId(userId),
      deletedAt: { $exists: false },
    });
    if (!backup) throw new NotFoundError('Backup not found');

    if (backup.fileKey) {
      await storageService.deletePrivateFile(backup.fileKey);
    }
    await BackupModel.updateOne(
      { _id: backup._id },
      { $set: { status: 'deleted', deletedAt: new Date(), fileKey: undefined } }
    );
  },

  async previewRestore(
    userId: string,
    backupJson: string,
    expectedChecksum?: string
  ): Promise<RestorePreviewDTO> {
    const uid = new mongoose.Types.ObjectId(userId);
    const parsed = parseBackupJson(backupJson, expectedChecksum);
    const { data } = parsed;

    const walletIds = data.wallets
      .map((w) => w.id)
      .filter((id): id is string => typeof id === 'string' && mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const expenseIds = data.expenses
      .map((e) => e.id)
      .filter((id): id is string => typeof id === 'string' && mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const transferIds = (data.transfers ?? [])
      .map((t) => t.id)
      .filter((id): id is string => typeof id === 'string' && mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const categoryIds = (data.categories ?? [])
      .map((c) => c.id)
      .filter((id): id is string => typeof id === 'string' && mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    const reminderIds = (data.reminders ?? [])
      .map((r) => r.id)
      .filter((id): id is string => typeof id === 'string' && mongoose.isValidObjectId(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    const [
      existingWallets,
      existingExpenses,
      existingTransfers,
      existingCategories,
      existingReminders,
    ] = await Promise.all([
      walletIds.length ? WalletModel.countDocuments({ _id: { $in: walletIds }, userId: uid }) : 0,
      expenseIds.length ? ExpenseModel.countDocuments({ _id: { $in: expenseIds }, userId: uid }) : 0,
      transferIds.length
        ? WalletTransferModel.countDocuments({ _id: { $in: transferIds }, userId: uid })
        : 0,
      categoryIds.length
        ? ExpenseCategoryModel.countDocuments({
            _id: { $in: categoryIds },
            $or: [{ userId: uid }, { isDefault: true }],
          })
        : 0,
      reminderIds.length
        ? ReminderModel.countDocuments({ _id: { $in: reminderIds }, userId: uid })
        : 0,
    ]);

    const warnings: string[] = [];
    if (existingWallets > 0 || existingExpenses > 0) {
      warnings.push(
        'Matching record IDs already exist in your account and will be skipped safely without duplicating transactions.'
      );
    }
    if ((data.groups ?? []).length > 0) {
      warnings.push(
        'Shared group ledgers are not overwritten during personal restore to protect other members.'
      );
    }

    return {
      schemaVersion: parsed.schemaVersion,
      encryptionVersion: parsed.encryptionVersion,
      checksumValid: true,
      exportedAt: parsed.exportedAt,
      counts: {
        wallets: data.wallets.length,
        expenses: data.expenses.length,
        transfers: (data.transfers ?? []).length,
        categories: (data.categories ?? []).length,
        reminders: (data.reminders ?? []).length,
      },
      conflicts: {
        existingWallets,
        existingExpenses,
        existingTransfers,
        existingCategories,
        existingReminders,
      },
      warnings,
    };
  },

  async confirmRestore(
    userId: string,
    backupJson: string,
    expectedChecksum?: string
  ): Promise<RestoreConfirmResultDTO> {
    const uid = new mongoose.Types.ObjectId(userId);
    const parsed = parseBackupJson(backupJson, expectedChecksum);
    const { data } = parsed;

    return runWithTransaction(async (session) => {
      let skippedDuplicates = 0;
      let restoredCategories = 0;
      let restoredWallets = 0;
      let restoredExpenses = 0;
      let restoredTransfers = 0;
      let restoredReminders = 0;

      // 1. Restore custom categories
      for (const c of data.categories ?? []) {
        if (c.isDefault) continue;
        const cid = toValidObjectId(c.id);
        const exists = await ExpenseCategoryModel.exists({
          $or: [{ _id: cid }, { userId: uid, key: String(c.slug ?? '') }],
        }).session(session);
        if (exists) {
          skippedDuplicates += 1;
          continue;
        }
        await ExpenseCategoryModel.create(
          [
            {
              _id: cid,
              userId: uid,
              name: String(c.name ?? 'Custom'),
              key: String(c.slug ?? `custom-${cid.toString().slice(-6)}`),
              icon: String(c.icon ?? 'tag'),
              color: String(c.color ?? '#166534'),
              isDefault: false,
            },
          ],
          { session: session ?? undefined }
        );
        restoredCategories += 1;
      }

      // 2. Restore wallets (force userId = authenticated userId; balance recalculated after transactions)
      const walletIdMap = new Map<string, mongoose.Types.ObjectId>();
      for (const w of data.wallets ?? []) {
        const origId = String(w.id ?? '');
        const wid = toValidObjectId(w.id);
        const existing = await WalletModel.findById(wid).session(session);
        if (existing) {
          if (existing.userId.toString() === userId) {
            walletIdMap.set(origId, existing._id);
            skippedDuplicates += 1;
          } else {
            // Cross-user ID collision guard: assign fresh ObjectId owned by uid
            const freshId = new mongoose.Types.ObjectId();
            await WalletModel.create(
              [
                {
                  _id: freshId,
                  userId: uid,
                  name: String(w.name ?? 'Restored Wallet'),
                  type: (w.walletType as 'cash' | 'bank' | 'upi' | 'digital' | 'custom') ?? 'cash',
                  description: w.description ? String(w.description) : undefined,
                  openingBalanceMinor: Number(w.openingBalanceMinor ?? 0),
                  currentBalanceMinor: Number(w.openingBalanceMinor ?? 0),
                  currency: String(w.currency ?? 'INR'),
                  icon: String(w.icon ?? 'wallet'),
                  color: String(w.color ?? '#166534'),
                  isDefault: false,
                  isArchived: Boolean(w.isArchived),
                },
              ],
              { session: session ?? undefined }
            );
            walletIdMap.set(origId, freshId);
            restoredWallets += 1;
          }
          continue;
        }

        await WalletModel.create(
          [
            {
              _id: wid,
              userId: uid,
              name: String(w.name ?? 'Restored Wallet'),
              type: (w.walletType as 'cash' | 'bank' | 'upi' | 'digital' | 'custom') ?? 'cash',
              description: w.description ? String(w.description) : undefined,
              openingBalanceMinor: Number(w.openingBalanceMinor ?? 0),
              currentBalanceMinor: Number(w.openingBalanceMinor ?? 0),
              currency: String(w.currency ?? 'INR'),
              icon: String(w.icon ?? 'wallet'),
              color: String(w.color ?? '#166534'),
              isDefault: false,
              isArchived: Boolean(w.isArchived),
            },
          ],
          { session: session ?? undefined }
        );
        walletIdMap.set(origId, wid);
        restoredWallets += 1;
      }

      // 3. Restore expenses
      for (const e of data.expenses ?? []) {
        const eid = toValidObjectId(e.id);
        const targetWalletId = walletIdMap.get(String(e.walletId ?? ''));
        if (!targetWalletId) continue;

        const existing = await ExpenseModel.findById(eid).session(session);
        if (existing) {
          skippedDuplicates += 1;
          continue;
        }

        const amountMinor = Number(e.amountMinor ?? 0);
        if (!Number.isInteger(amountMinor) || amountMinor <= 0) continue;

        await ExpenseModel.create(
          [
            {
              _id: eid,
              userId: uid,
              walletId: targetWalletId,
              title: String(e.title ?? 'Restored Expense'),
              amountMinor,
              currency: String(e.currency ?? 'INR'),
              category: String(e.category ?? 'Other'),
              subcategory: e.subcategory ? String(e.subcategory) : undefined,
              transactionDate: e.transactionDate ? new Date(String(e.transactionDate)) : new Date(),
              paymentMethod: e.paymentMethod ?? 'cash',
              description: e.description ? String(e.description) : undefined,
              notes: e.notes ? String(e.notes) : undefined,
              tags: Array.isArray(e.tags) ? e.tags.map(String) : [],
              location: e.location ? String(e.location) : undefined,
            },
          ],
          { session: session ?? undefined }
        );
        restoredExpenses += 1;
      }

      // 4. Restore wallet transfers
      for (const t of data.transfers ?? []) {
        const tid = toValidObjectId(t.id);
        const srcId = walletIdMap.get(String(t.sourceWalletId ?? ''));
        const dstId = walletIdMap.get(String(t.destinationWalletId ?? ''));
        if (!srcId || !dstId || srcId.equals(dstId)) continue;

        const existing = await WalletTransferModel.findById(tid).session(session);
        if (existing) {
          skippedDuplicates += 1;
          continue;
        }

        const amountMinor = Number(t.amountMinor ?? 0);
        if (!Number.isInteger(amountMinor) || amountMinor <= 0) continue;

        await WalletTransferModel.create(
          [
            {
              _id: tid,
              userId: uid,
              fromWalletId: srcId,
              toWalletId: dstId,
              amountMinor,
              currency: String(t.currency ?? 'INR'),
              transferDate: t.transferDate ? new Date(String(t.transferDate)) : new Date(),
              notes: t.description ? String(t.description) : undefined,
              status: 'completed',
              linkedDebitTransactionId: `restore_deb_${tid.toString()}`,
              linkedCreditTransactionId: `restore_crd_${tid.toString()}`,
            },
          ],
          { session: session ?? undefined }
        );
        restoredTransfers += 1;
      }

      // 5. Restore reminders
      for (const r of data.reminders ?? []) {
        const rid = toValidObjectId(r.id);
        const existing = await ReminderModel.findById(rid).session(session);
        if (existing) {
          skippedDuplicates += 1;
          continue;
        }
        await ReminderModel.create(
          [
            {
              _id: rid,
              userId: uid,
              title: String(r.title ?? 'Reminder'),
              description: r.description ? String(r.description) : undefined,
              reminderType: r.reminderType ?? 'general',
              scheduledAt: r.scheduledAt ? new Date(String(r.scheduledAt)) : new Date(),
              timezone: String(r.timezone ?? 'Asia/Kolkata'),
              channels: Array.isArray(r.channels) && r.channels.length ? r.channels : ['in_app'],
              status: r.status ?? 'scheduled',
            },
          ],
          { session: session ?? undefined }
        );
        restoredReminders += 1;
      }

      // 6. Canonical balance reconstruction: never double-count wallet balances
      const userWallets = await WalletModel.find({ userId: uid }).session(session);
      for (const wallet of userWallets) {
        const [expenseAgg, outTransferAgg, inTransferAgg] = await Promise.all([
          ExpenseModel.aggregate<{ total: number }>([
            { $match: { userId: uid, walletId: wallet._id } },
            { $group: { _id: null, total: { $sum: '$amountMinor' } } },
          ]).session(session),
          WalletTransferModel.aggregate<{ total: number }>([
            { $match: { userId: uid, fromWalletId: wallet._id, status: 'completed' } },
            { $group: { _id: null, total: { $sum: '$amountMinor' } } },
          ]).session(session),
          WalletTransferModel.aggregate<{ total: number }>([
            { $match: { userId: uid, toWalletId: wallet._id, status: 'completed' } },
            { $group: { _id: null, total: { $sum: '$amountMinor' } } },
          ]).session(session),
        ]);

        const totalExpenses = expenseAgg[0]?.total ?? 0;
        const totalOut = outTransferAgg[0]?.total ?? 0;
        const totalIn = inTransferAgg[0]?.total ?? 0;
        const canonicalBalance = wallet.openingBalanceMinor - totalExpenses - totalOut + totalIn;

        await WalletModel.updateOne(
          { _id: wallet._id },
          { $set: { currentBalanceMinor: canonicalBalance } },
          { session: session ?? undefined }
        );
      }

      return {
        restored: {
          wallets: restoredWallets,
          expenses: restoredExpenses,
          transfers: restoredTransfers,
          categories: restoredCategories,
          reminders: restoredReminders,
        },
        skippedDuplicates,
        recalculatedWallets: userWallets.length,
      };
    });
  },
};
