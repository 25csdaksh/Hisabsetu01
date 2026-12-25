import JSZip from 'jszip';
import mongoose from 'mongoose';
import PDFDocument from 'pdfkit';
import type { ExportFormat, ExportType } from '@hisabsetu/constants';
import type { ExportJobDTO } from '@hisabsetu/shared';
import { env } from '../config/env.js';
import {
  AttachmentModel,
  ExpenseCategoryModel,
  ExpenseModel,
  ExportJobModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  GroupSettlementModel,
  NotificationModel,
  ReceiptScanModel,
  ReminderModel,
  UserModel,
  UserProfileModel,
  WalletModel,
  WalletTransferModel,
  type IExportJob,
} from '../models/index.js';
import { AppError, ConflictError, NotFoundError } from '../utils/errors.js';
import { getPeriodBounds, validateTimeZone } from '../utils/timezone.js';
import { notificationService } from './notification.service.js';
import { sha256Buffer, storageService } from './storage.service.js';

type Format = ExportFormat;
type JobType = ExportType;
type JobDTO = ExportJobDTO;

const EXPORT_TTL_HOURS = 24;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let str = value instanceof Date ? value.toISOString() : String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvFromRows(headers: string[], rows: Record<string, unknown>[]): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const dataLines = rows.map((row) =>
    headers.map((h) => sanitizeCsvCell(row[h])).join(',')
  );
  return `\uFEFF${[headerLine, ...dataLines].join('\r\n')}`;
}

export function toExportJobDTO(job: IExportJob): JobDTO {
  return {
    id: job._id.toString(),
    userId: job.userId.toString(),
    exportType: job.exportType,
    format: job.format,
    filters: job.filters,
    status: job.status,
    progress: job.progress,
    fileName: job.fileName,
    fileSize: job.fileSize,
    checksum: job.checksum,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    downloadUrl:
      job.status === 'completed' ? `/api/v1/exports/${job._id.toString()}/download` : undefined,
    requestedAt: job.requestedAt.toISOString(),
    startedAt: job.startedAt?.toISOString(),
    completedAt: job.completedAt?.toISOString(),
    expiresAt: job.expiresAt?.toISOString(),
    createdAt: job.createdAt.toISOString(),
  };
}

interface ExportFilters {
  startDate?: string;
  endDate?: string;
  timezone?: string;
  walletId?: string;
  groupId?: string;
  category?: string;
  includeArchived?: boolean;
}

export interface GatheredExportData {
  metadata: {
    schemaVersion: string;
    exportedAt: string;
    exportType: JobType;
    timezone: string;
    preferredCurrency: string;
    filters: ExportFilters;
  };
  profile: {
    user: Record<string, unknown> | null;
    preferences: Record<string, unknown> | null;
    notificationPreferences: Record<string, unknown> | null;
  };
  wallets: Record<string, unknown>[];
  transfers: Record<string, unknown>[];
  expenses: Record<string, unknown>[];
  categories: Record<string, unknown>[];
  groups: Record<string, unknown>[];
  members: Record<string, unknown>[];
  groupExpenses: Record<string, unknown>[];
  settlements: Record<string, unknown>[];
  receipts: Record<string, unknown>[];
  attachments: Record<string, unknown>[];
  notifications: Record<string, unknown>[];
  reminders: Record<string, unknown>[];
}

function buildDateRangeFilter(filters: ExportFilters, timeZone: string): Record<string, Date> | null {
  if (!filters.startDate && !filters.endDate) return null;
  const bounds = getPeriodBounds(
    'custom',
    timeZone,
    new Date(),
    filters.startDate,
    filters.endDate
  );
  return { $gte: bounds.startDate, $lte: bounds.endDate };
}

function wantsSection(exportType: JobType, section: JobType): boolean {
  return exportType === 'all' || exportType === section;
}

export async function gatherUserExportData(
  userId: string,
  exportType: JobType,
  filters: ExportFilters = {}
): Promise<GatheredExportData> {
  const uid = new mongoose.Types.ObjectId(userId);
  const [user, userProfile] = await Promise.all([
    UserModel.findById(uid)
      .select('fullName email normalizedEmail isEmailVerified accountStatus role lastLoginAt createdAt')
      .lean(),
    UserProfileModel.findOne({ userId: uid }).lean(),
  ]);

  const timeZone = validateTimeZone(filters.timezone ?? userProfile?.timezone);
  const preferredCurrency = userProfile?.preferredCurrency ?? 'INR';
  const dateRange = buildDateRangeFilter(filters, timeZone);

  const result: GatheredExportData = {
    metadata: {
      schemaVersion: '1.0.0',
      exportedAt: new Date().toISOString(),
      exportType,
      timezone: timeZone,
      preferredCurrency,
      filters,
    },
    profile: {
      user: wantsSection(exportType, 'profile') && user
        ? {
            id: user._id.toString(),
            fullName: user.fullName,
            email: user.email,
            isEmailVerified: user.isEmailVerified,
            accountStatus: user.accountStatus,
            lastLoginAt: user.lastLoginAt,
            createdAt: user.createdAt,
          }
        : null,
      preferences: wantsSection(exportType, 'profile') && userProfile
        ? {
            phoneNumber: userProfile.phoneNumber,
            preferredLanguage: userProfile.preferredLanguage,
            preferredCurrency: userProfile.preferredCurrency,
            timezone: userProfile.timezone,
          }
        : null,
      notificationPreferences: wantsSection(exportType, 'profile') && userProfile
        ? {
            notificationPreferences: userProfile.notificationPreferences,
          }
        : null,
    },
    wallets: [],
    transfers: [],
    expenses: [],
    categories: [],
    groups: [],
    members: [],
    groupExpenses: [],
    settlements: [],
    receipts: [],
    attachments: [],
    notifications: [],
    reminders: [],
  };

  if (wantsSection(exportType, 'wallets')) {
    const walletQuery: Record<string, unknown> = { userId: uid };
    if (!filters.includeArchived) walletQuery.isArchived = false;
    const wallets = await WalletModel.find(walletQuery).sort({ createdAt: 1 }).lean();
    result.wallets = wallets.map((w) => ({
      id: w._id.toString(),
      name: w.name,
      walletType: w.type,
      description: w.description ?? '',
      openingBalanceMinor: w.openingBalanceMinor,
      currentBalanceMinor: w.currentBalanceMinor,
      currency: w.currency,
      icon: w.icon,
      color: w.color,
      isDefault: w.isDefault,
      isArchived: w.isArchived,
      createdAt: w.createdAt,
    }));

    const transferQuery: Record<string, unknown> = { userId: uid };
    if (dateRange) transferQuery.transferDate = dateRange;
    const transfers = await WalletTransferModel.find(transferQuery)
      .sort({ transferDate: -1 })
      .lean();
    result.transfers = transfers.map((t) => ({
      id: t._id.toString(),
      sourceWalletId: t.fromWalletId.toString(),
      destinationWalletId: t.toWalletId.toString(),
      amountMinor: t.amountMinor,
      currency: t.currency,
      transferDate: t.transferDate,
      description: t.notes ?? '',
      status: t.status,
      createdAt: t.createdAt,
    }));
  }

  if (wantsSection(exportType, 'expenses')) {
    const expenseQuery: Record<string, unknown> = { userId: uid };
    if (dateRange) expenseQuery.transactionDate = dateRange;
    if (filters.walletId && mongoose.isValidObjectId(filters.walletId)) {
      expenseQuery.walletId = new mongoose.Types.ObjectId(filters.walletId);
    }
    if (filters.category) expenseQuery.category = filters.category;

    const cursor = ExpenseModel.find(expenseQuery).sort({ transactionDate: -1 }).lean().cursor();
    for await (const e of cursor) {
      result.expenses.push({
        id: e._id.toString(),
        walletId: e.walletId.toString(),
        title: e.title,
        amountMinor: e.amountMinor,
        currency: e.currency,
        category: e.category,
        subcategory: e.subcategory ?? '',
        transactionDate: e.transactionDate,
        paymentMethod: e.paymentMethod,
        description: e.description ?? '',
        notes: e.notes ?? '',
        tags: e.tags ?? [],
        location: e.location ?? '',
        createdAt: e.createdAt,
      });
    }

    const categories = await ExpenseCategoryModel.find({
      $or: [{ userId: uid }, { isDefault: true }],
    })
      .sort({ name: 1 })
      .lean();
    result.categories = categories.map((c) => ({
      id: c._id.toString(),
      name: c.name,
      slug: c.key,
      icon: c.icon,
      color: c.color,
      isDefault: c.isDefault,
      isCustom: !c.isDefault,
    }));
  }

  if (wantsSection(exportType, 'groups') || wantsSection(exportType, 'settlements')) {
    const memberships = await GroupMemberModel.find({ userId: uid, status: 'active' }).lean();
    const memberGroupIds = memberships
      .map((m) => m.groupId)
      .filter((gid) => !filters.groupId || gid.toString() === filters.groupId);

    if (memberGroupIds.length > 0) {
      const [groups, allMembers] = await Promise.all([
        GroupModel.find({ _id: { $in: memberGroupIds } }).lean(),
        GroupMemberModel.find({ groupId: { $in: memberGroupIds }, status: 'active' }).lean(),
      ]);

      if (wantsSection(exportType, 'groups')) {
        result.groups = groups.map((g) => ({
          id: g._id.toString(),
          name: g.name,
          description: g.description ?? '',
          currency: g.currency,
          category: g.category,
          status: g.status,
          createdAt: g.createdAt,
        }));
        result.members = allMembers.map((m) => ({
          id: m._id.toString(),
          groupId: m.groupId.toString(),
          userId: m.userId.toString(),
          role: m.role,
          status: m.status,
          joinedAt: m.joinedAt,
        }));

        const geQuery: Record<string, unknown> = {
          groupId: { $in: memberGroupIds },
          isDeleted: { $ne: true },
        };
        if (dateRange) geQuery.expenseDate = dateRange;
        const geCursor = GroupExpenseModel.find(geQuery).sort({ expenseDate: -1 }).lean().cursor();
        for await (const ge of geCursor) {
          result.groupExpenses.push({
            id: ge._id.toString(),
            groupId: ge.groupId.toString(),
            description: ge.description ?? ge.title,
            totalAmountMinor: ge.totalAmountMinor,
            currency: ge.currency,
            paidBy: ge.paidByUserId.toString(),
            category: ge.category,
            splitMethod: ge.splitMethod,
            participants: ge.splits.map((p) => ({
              userId: p.userId.toString(),
              shareMinor: p.shareMinor,
              percentage: p.percentage,
              shares: p.shares,
            })),
            expenseDate: ge.expenseDate,
            notes: ge.notes ?? '',
            createdAt: ge.createdAt,
          });
        }
      }

      if (wantsSection(exportType, 'settlements')) {
        const setQuery: Record<string, unknown> = {
          groupId: { $in: memberGroupIds },
          status: { $ne: 'reversed' },
        };
        if (dateRange) setQuery.settledAt = dateRange;
        const settlements = await GroupSettlementModel.find(setQuery)
          .sort({ settledAt: -1 })
          .lean();
        result.settlements = settlements.map((s) => ({
          id: s._id.toString(),
          groupId: s.groupId.toString(),
          fromUserId: s.fromUserId.toString(),
          toUserId: s.toUserId.toString(),
          amountMinor: s.amountMinor,
          currency: s.currency,
          status: s.status,
          notes: s.notes ?? '',
          settledAt: s.settledAt,
        }));
      }
    }
  }

  if (wantsSection(exportType, 'receipts')) {
    const receipts = await ReceiptScanModel.find({ userId: uid }).sort({ createdAt: -1 }).lean();
    result.receipts = receipts.map((r) => ({
      id: r._id.toString(),
      status: r.status,
      ocrLanguage: r.ocrLanguage,
      originalFileName: r.originalFileMetadata?.originalName,
      mimeType: r.originalFileMetadata?.mimeType,
      fileSize: r.originalFileMetadata?.sizeBytes,
      extractedData: {
        merchantName: r.merchantName,
        totalAmountMinor: r.totalAmountMinor,
        extractedDate: r.extractedDate,
        currency: r.currency,
      },
      linkedExpenseId: r.expenseId?.toString(),
      createdAt: r.createdAt,
    }));

    const attachments = await AttachmentModel.find({
      userId: uid,
      deletedAt: { $exists: false },
    })
      .sort({ createdAt: -1 })
      .lean();
    result.attachments = attachments.map((a) => ({
      id: a._id.toString(),
      transactionType: a.transactionType,
      transactionId: a.transactionId?.toString(),
      originalFileName: a.originalName,
      mimeType: a.mimeType,
      fileSize: a.sizeBytes,
      createdAt: a.createdAt,
    }));
  }

  if (wantsSection(exportType, 'notifications')) {
    const [notifications, reminders] = await Promise.all([
      NotificationModel.find({ userId: uid }).sort({ createdAt: -1 }).limit(1000).lean(),
      ReminderModel.find({ userId: uid }).sort({ scheduledAt: -1 }).lean(),
    ]);
    result.notifications = notifications.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      message: n.message,
      priority: n.priority,
      status: n.isRead ? 'read' : 'unread',
      readAt: n.readAt,
      createdAt: n.createdAt,
    }));
    result.reminders = reminders.map((r) => ({
      id: r._id.toString(),
      title: r.title,
      description: r.description ?? '',
      reminderType: r.reminderType,
      scheduledAt: r.scheduledAt,
      timezone: r.timezone,
      channels: r.channels,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }

  return result;
}

export function renderExportCsv(data: GatheredExportData, exportType: JobType): Buffer {
  if (exportType === 'wallets') {
    const csv = buildCsvFromRows(
      ['id', 'name', 'walletType', 'currency', 'openingBalanceMinor', 'currentBalanceMinor', 'isDefault', 'isArchived'],
      data.wallets
    );
    return Buffer.from(csv, 'utf8');
  }
  if (exportType === 'groups') {
    const csv = buildCsvFromRows(
      ['id', 'groupId', 'description', 'totalAmountMinor', 'currency', 'paidBy', 'category', 'splitMethod', 'expenseDate'],
      data.groupExpenses
    );
    return Buffer.from(csv, 'utf8');
  }
  if (exportType === 'settlements') {
    const csv = buildCsvFromRows(
      ['id', 'groupId', 'fromUserId', 'toUserId', 'amountMinor', 'currency', 'status', 'settledAt', 'notes'],
      data.settlements
    );
    return Buffer.from(csv, 'utf8');
  }
  if (exportType === 'receipts') {
    const csv = buildCsvFromRows(
      ['id', 'status', 'ocrLanguage', 'originalFileName', 'mimeType', 'fileSize', 'linkedExpenseId', 'createdAt'],
      data.receipts
    );
    return Buffer.from(csv, 'utf8');
  }
  if (exportType === 'notifications') {
    const csv = buildCsvFromRows(
      ['id', 'title', 'reminderType', 'scheduledAt', 'timezone', 'status', 'createdAt'],
      data.reminders
    );
    return Buffer.from(csv, 'utf8');
  }

  // Default & 'expenses' / 'all': export personal expenses CSV
  const rows = data.expenses.map((e) => ({
    ...e,
    tags: Array.isArray(e.tags) ? e.tags.join('|') : '',
  }));
  const csv = buildCsvFromRows(
    [
      'id',
      'transactionDate',
      'title',
      'amountMinor',
      'currency',
      'category',
      'subcategory',
      'paymentMethod',
      'walletId',
      'description',
      'notes',
      'tags',
      'location',
    ],
    rows
  );
  return Buffer.from(csv, 'utf8');
}

export function renderExportJson(data: GatheredExportData): Buffer {
  return Buffer.from(JSON.stringify(data, null, 2), 'utf8');
}

export async function renderExportZip(data: GatheredExportData): Promise<Buffer> {
  const zip = new JSZip();
  const root = zip.folder('hisabsetu-export')!;
  const files: Array<{ path: string; content: Buffer }> = [];

  const addJson = (relPath: string, payload: unknown) => {
    const buf = Buffer.from(JSON.stringify(payload, null, 2), 'utf8');
    files.push({ path: relPath, content: buf });
    root.file(relPath, buf);
  };

  addJson('profile/user.json', data.profile.user ?? {});
  addJson('profile/preferences.json', {
    profile: data.profile.preferences,
    notifications: data.profile.notificationPreferences,
  });
  addJson('wallets/wallets.json', data.wallets);
  addJson('wallets/transfers.json', data.transfers);
  addJson('expenses/expenses.json', data.expenses);
  addJson('expenses/categories.json', data.categories);
  addJson('groups/groups.json', data.groups);
  addJson('groups/members.json', data.members);
  addJson('groups/group-expenses.json', data.groupExpenses);
  addJson('groups/settlements.json', data.settlements);
  addJson('receipts/receipt-metadata.json', {
    receipts: data.receipts,
    attachments: data.attachments,
  });
  addJson('notifications/notifications.json', data.notifications);
  addJson('reminders/reminders.json', data.reminders);

  const manifest = {
    ...data.metadata,
    files: files.map((f) => ({
      path: f.path,
      sizeBytes: f.content.length,
      sha256: sha256Buffer(f.content),
    })),
  };
  root.file('manifest.json', JSON.stringify(manifest, null, 2));

  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}

function getMimeAndExtension(format: Format): { mimeType: string; extension: string } {
  if (format === 'csv') return { mimeType: 'text/csv; charset=utf-8', extension: 'csv' };
  if (format === 'pdf') return { mimeType: 'application/pdf', extension: 'pdf' };
  if (format === 'zip') return { mimeType: 'application/zip', extension: 'zip' };
  return { mimeType: 'application/json; charset=utf-8', extension: 'json' };
}

function renderExportPdf(data: GatheredExportData, exportType: JobType): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    // Header
    doc.fontSize(20).fillColor('#11161A').text('HisabSetu — Financial Export Report');
    doc.moveDown(0.3);
    doc
      .fontSize(9)
      .fillColor('#4B5563')
      .text(
        `Export Type: ${exportType.toUpperCase()}  |  Generated: ${new Date(data.metadata.exportedAt).toLocaleString()}  |  Timezone: ${data.metadata.timezone}  |  Currency: ${data.metadata.preferredCurrency}`
      );
    doc.moveDown(0.8);
    doc.moveTo(40, doc.y).lineTo(555, doc.y).strokeColor('#E5E7EB').stroke();
    doc.moveDown(0.8);

    const writeSection = (title: string, rows: Record<string, unknown>[], columns: Array<{ key: string; label: string }>) => {
      if (rows.length === 0) return;
      if (doc.y > 700) doc.addPage();
      doc.fontSize(13).fillColor('#11161A').text(`${title} (${rows.length})`);
      doc.moveDown(0.4);
      for (const row of rows.slice(0, 500)) {
        if (doc.y > 750) doc.addPage();
        const line = columns
          .map((col) => {
            const raw = row[col.key];
            if (raw === null || raw === undefined || raw === '') return null;
            const val = raw instanceof Date ? raw.toISOString().slice(0, 10) : Array.isArray(raw) ? raw.join(', ') : String(raw);
            return `${col.label}: ${val}`;
          })
          .filter(Boolean)
          .join('  •  ');
        doc.fontSize(8.5).fillColor('#1F2937').text(line || '—', { lineGap: 2 });
        doc.moveDown(0.15);
      }
      doc.moveDown(0.7);
    };

    if (exportType === 'all' || exportType === 'expenses') {
      writeSection('Personal Expenses', data.expenses, [
        { key: 'transactionDate', label: 'Date' },
        { key: 'title', label: 'Title' },
        { key: 'category', label: 'Category' },
        { key: 'amount', label: 'Amount' },
        { key: 'currency', label: 'Currency' },
        { key: 'paymentMethod', label: 'Method' },
        { key: 'walletName', label: 'Wallet' },
        { key: 'description', label: 'Summary' },
        { key: 'notes', label: 'Notes' },
        { key: 'tags', label: 'Tags' },
      ]);
    }

    if (exportType === 'all' || exportType === 'wallets') {
      writeSection('Wallets', data.wallets, [
        { key: 'name', label: 'Wallet' },
        { key: 'type', label: 'Type' },
        { key: 'currency', label: 'Currency' },
        { key: 'currentBalance', label: 'Balance' },
      ]);
      writeSection('Wallet Transfers', data.transfers, [
        { key: 'transferDate', label: 'Date' },
        { key: 'fromWalletName', label: 'From' },
        { key: 'toWalletName', label: 'To' },
        { key: 'amount', label: 'Amount' },
        { key: 'currency', label: 'Currency' },
      ]);
    }

    if (exportType === 'all' || exportType === 'groups') {
      writeSection('Groups', data.groups, [
        { key: 'name', label: 'Group' },
        { key: 'category', label: 'Category' },
        { key: 'currency', label: 'Currency' },
        { key: 'status', label: 'Status' },
      ]);
      writeSection('Group Expenses', data.groupExpenses, [
        { key: 'expenseDate', label: 'Date' },
        { key: 'title', label: 'Title' },
        { key: 'totalAmount', label: 'Total' },
        { key: 'currency', label: 'Currency' },
        { key: 'splitMethod', label: 'Split' },
      ]);
    }

    if (exportType === 'all' || exportType === 'settlements') {
      writeSection('Group Settlements', data.settlements, [
        { key: 'settledAt', label: 'Date' },
        { key: 'amount', label: 'Amount' },
        { key: 'currency', label: 'Currency' },
        { key: 'status', label: 'Status' },
        { key: 'notes', label: 'Notes' },
      ]);
    }

    if (exportType === 'all' || exportType === 'receipts') {
      writeSection('Receipts', data.receipts, [
        { key: 'merchantName', label: 'Merchant' },
        { key: 'ocrStatus', label: 'Status' },
        { key: 'extractedDate', label: 'Date' },
      ]);
    }

    if (exportType === 'all' || exportType === 'notifications') {
      writeSection('Notifications', data.notifications, [
        { key: 'createdAt', label: 'Date' },
        { key: 'title', label: 'Title' },
        { key: 'message', label: 'Message' },
      ]);
    }

    if (
      data.expenses.length === 0 &&
      data.wallets.length === 0 &&
      data.groups.length === 0 &&
      data.settlements.length === 0
    ) {
      doc.fontSize(11).fillColor('#4B5563').text('No records found for the selected export filters.');
    }

    doc.end();
  });
}

export async function processExportJobRecord(job: IExportJob): Promise<IExportJob> {
  try {
    await ExportJobModel.updateOne({ _id: job._id }, { $set: { progress: 25 } });
    const data = await gatherUserExportData(
      job.userId.toString(),
      job.exportType,
      (job.filters as ExportFilters) ?? {}
    );
    await ExportJobModel.updateOne({ _id: job._id }, { $set: { progress: 65 } });

    let buffer: Buffer;
    if (job.format === 'csv') {
      buffer = renderExportCsv(data, job.exportType);
    } else if (job.format === 'pdf') {
      buffer = await renderExportPdf(data, job.exportType);
    } else if (job.format === 'zip') {
      buffer = await renderExportZip(data);
    } else {
      buffer = renderExportJson(data);
    }

    const { mimeType, extension } = getMimeAndExtension(job.format);
    const saved = await storageService.savePrivateFile({
      userId: job.userId.toString(),
      buffer,
      extension,
      subDir: 'exports',
    });

    const expiresAt = new Date(Date.now() + EXPORT_TTL_HOURS * 60 * 60 * 1000);
    const timestamp = new Date().toISOString().slice(0, 10);
    const fileName = `hisabsetu-${job.exportType}-${timestamp}.${extension}`;

    const updated = await ExportJobModel.findOneAndUpdate(
      { _id: job._id, status: 'processing' },
      {
        $set: {
          status: 'completed',
          progress: 100,
          fileKey: saved.storageKey,
          fileName,
          mimeType,
          fileSize: saved.size,
          checksum: saved.sha256Hash,
          completedAt: new Date(),
          expiresAt,
          lockedAt: undefined,
          lockedBy: undefined,
        },
      },
      { new: true }
    );

    if (updated) {
      await notificationService
        .notifyUser({
          userId: job.userId.toString(),
          type: 'account_notice',
          title: 'Data export ready',
          message: `Your ${job.exportType} ${job.format.toUpperCase()} export is ready to download.`,
          actionUrl: '/settings/data-management',
          idempotencyKey: `export_done:${job._id.toString()}`,
        })
        .catch(() => undefined);
      return updated;
    }
    return job;
  } catch (err) {
    const attempts = job.attempts + 1;
    const exhausted = attempts >= job.maxAttempts;
    const backoffMs = Math.min(60_000, Math.pow(2, attempts) * 2000);
    const updated = await ExportJobModel.findByIdAndUpdate(
      job._id,
      {
        $set: {
          status: exhausted ? 'failed' : 'queued',
          attempts,
          nextAttemptAt: new Date(Date.now() + backoffMs),
          errorCode: 'EXPORT_PROCESSING_ERROR',
          errorMessage: err instanceof Error ? err.message.slice(0, 200) : 'Export failed',
          lockedAt: undefined,
          lockedBy: undefined,
        },
      },
      { new: true }
    );
    return updated ?? job;
  }
}

export async function claimAndProcessNextExportJob(workerId = 'api-worker'): Promise<boolean> {
  const now = new Date();
  const staleLockCutoff = new Date(now.getTime() - 5 * 60 * 1000);

  const job = await ExportJobModel.findOneAndUpdate(
    {
      $or: [
        { status: 'queued', nextAttemptAt: { $lte: now } },
        { status: 'processing', lockedAt: { $lte: staleLockCutoff } },
      ],
    },
    {
      $set: {
        status: 'processing',
        startedAt: now,
        lockedAt: now,
        lockedBy: workerId,
      },
    },
    { sort: { requestedAt: 1 }, new: true }
  );

  if (!job) return false;
  await processExportJobRecord(job);
  return true;
}

export const exportService = {
  async createExportJob(
    userId: string,
    input: {
      exportType: JobType;
      format: Format;
      filters?: ExportFilters;
      idempotencyKey?: string;
    }
  ): Promise<JobDTO> {
    if (input.idempotencyKey) {
      const existing = await ExportJobModel.findOne({
        userId: new mongoose.Types.ObjectId(userId),
        idempotencyKey: input.idempotencyKey,
      });
      if (existing) return toExportJobDTO(existing);
    }

    if (input.filters?.timezone) {
      validateTimeZone(input.filters.timezone);
    }

    const job = await ExportJobModel.create({
      userId: new mongoose.Types.ObjectId(userId),
      exportType: input.exportType,
      format: input.format,
      filters: input.filters,
      status: 'queued',
      progress: 0,
      requestedAt: new Date(),
      nextAttemptAt: new Date(),
      idempotencyKey: input.idempotencyKey,
    });

    if (env.NODE_ENV !== 'test') {
      setImmediate(() => {
        void claimAndProcessNextExportJob('inline-worker');
      });
    }

    return toExportJobDTO(job);
  },

  async listExportJobs(
    userId: string,
    query: { page: number; limit: number; status?: string; format?: string }
  ): Promise<{ items: JobDTO[]; total: number; page: number; limit: number }> {
    const filter: Record<string, unknown> = {
      userId: new mongoose.Types.ObjectId(userId),
    };
    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;

    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      ExportJobModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit),
      ExportJobModel.countDocuments(filter),
    ]);

    return {
      items: items.map(toExportJobDTO),
      total,
      page: query.page,
      limit: query.limit,
    };
  },

  async getExportJob(userId: string, exportId: string): Promise<JobDTO> {
    if (!mongoose.isValidObjectId(exportId)) {
      throw new NotFoundError('Export job not found');
    }
    const job = await ExportJobModel.findOne({
      _id: new mongoose.Types.ObjectId(exportId),
      userId: new mongoose.Types.ObjectId(userId),
    });
    if (!job) throw new NotFoundError('Export job not found');
    return toExportJobDTO(job);
  },

  async cancelExportJob(userId: string, exportId: string): Promise<JobDTO> {
    if (!mongoose.isValidObjectId(exportId)) {
      throw new NotFoundError('Export job not found');
    }
    const job = await ExportJobModel.findOneAndUpdate(
      {
        _id: new mongoose.Types.ObjectId(exportId),
        userId: new mongoose.Types.ObjectId(userId),
        status: { $in: ['queued', 'processing'] },
      },
      { $set: { status: 'cancelled', lockedAt: undefined, lockedBy: undefined } },
      { new: true }
    );
    if (!job) {
      throw new ConflictError('Export job cannot be cancelled in its current state');
    }
    return toExportJobDTO(job);
  },

  async getExportDownloadBuffer(
    userId: string,
    exportId: string
  ): Promise<{ buffer: Buffer; fileName: string; mimeType: string; checksum?: string }> {
    if (!mongoose.isValidObjectId(exportId)) {
      throw new NotFoundError('Export job not found');
    }
    const job = await ExportJobModel.findOne({
      _id: new mongoose.Types.ObjectId(exportId),
      userId: new mongoose.Types.ObjectId(userId),
    });
    if (!job) throw new NotFoundError('Export job not found');
    if (job.status !== 'completed' || !job.fileKey) {
      throw new AppError(400, 'EXPORT_NOT_READY', 'Export file is not ready for download');
    }
    if (job.expiresAt && job.expiresAt.getTime() < Date.now()) {
      await ExportJobModel.updateOne({ _id: job._id }, { $set: { status: 'expired' } });
      throw new AppError(410, 'EXPORT_EXPIRED', 'Export download has expired');
    }

    const buffer = await storageService.readPrivateFile(job.fileKey);
    if (job.checksum && sha256Buffer(buffer) !== job.checksum) {
      throw new AppError(500, 'EXPORT_INTEGRITY_FAILED', 'Export integrity check failed');
    }

    return {
      buffer,
      fileName: job.fileName ?? `export.${job.format}`,
      mimeType: job.mimeType ?? 'application/octet-stream',
      checksum: job.checksum,
    };
  },
};
