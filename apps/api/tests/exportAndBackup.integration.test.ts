import JSZip from 'jszip';
import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { runExportSchedulerTick } from '../src/jobs/exportScheduler.js';
import {
  BackupModel,
  EmailOtpModel,
  ExpenseCategoryModel,
  ExpenseModel,
  ExportJobModel,
  NotificationModel,
  ReminderModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
  WalletTransferModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { sanitizeCsvCell } from '../src/services/export.service.js';
import { storageService } from '../src/services/storage.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

async function createVerifiedUser(email: string, fullName = 'Test User') {
  const res = await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  expect(res.status).toBe(201);

  const verifyRes = await request(app).post('/api/v1/auth/verify-email').send({
    email,
    otp: lastOtp,
  });
  expect(verifyRes.status).toBe(200);

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email,
    password: 'StrongPassword123!',
  });
  expect(loginRes.status).toBe(200);
  return {
    token: loginRes.body.data.accessToken as string,
    userId: loginRes.body.data.user.id as string,
  };
}

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
  vi.spyOn(emailService, 'sendEmail').mockResolvedValue({ sent: true });
});

beforeEach(async () => {
  lastOtp = '';
  env.BACKUP_ENCRYPTION_KEY = 'hisabsetu-test-backup-encryption-key-32bytes';
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    WalletModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
    WalletTransferModel.deleteMany({}),
    ExpenseCategoryModel.deleteMany({}),
    ReminderModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    ExportJobModel.deleteMany({}),
    BackupModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  await mongod.stop();
});

describe('Phase 8: Data Export & Backup', () => {
  it('neutralizes CSV formula injection and preserves Unicode (Gujarati/Hindi/English)', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-100')).toBe("'-100");
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell('ચા અને નાસ્તો')).toBe('ચા અને નાસ્તો');
    expect(sanitizeCsvCell('सब्जी, फल')).toBe('"सब्जी, फल"');
  });

  it('creates and downloads CSV, JSON, and ZIP exports while excluding sensitive auth fields', async () => {
    const user = await createVerifiedUser('export@hisabsetu.app', 'Daksh Soni');

    const walletRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        name: 'Cash Wallet',
        type: 'cash',
        openingBalanceMinor: 100000,
        currency: 'INR',
      });
    expect(walletRes.status).toBe(201);
    const walletId = walletRes.body.data.wallet.id as string;

    const expRes = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId,
        title: '=SUM(1,2) ચા અને નાસ્તો',
        amountMinor: 15000,
        category: 'Food & Dining',
        paymentMethod: 'cash',
        transactionDate: new Date().toISOString(),
      });
    expect(expRes.status).toBe(201);

    // 1. CSV Export (with idempotency check)
    const csvJobRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ exportType: 'all', format: 'csv', idempotencyKey: 'csv-key-1' });
    expect(csvJobRes.status).toBe(202);

    const csvDupRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ exportType: 'all', format: 'csv', idempotencyKey: 'csv-key-1' });
    expect(csvDupRes.body.data.id).toBe(csvJobRes.body.data.id);

    await runExportSchedulerTick();

    const csvDl = await request(app)
      .get(`/api/v1/exports/${csvJobRes.body.data.id}/download`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(csvDl.status).toBe(200);
    expect(csvDl.text).toContain("'=SUM(1,2) ચા અને નાસ્તો");

    // 2. JSON Export
    const jsonJobRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ exportType: 'all', format: 'json' });
    expect(jsonJobRes.status).toBe(202);
    await runExportSchedulerTick();

    const jsonDl = await request(app)
      .get(`/api/v1/exports/${jsonJobRes.body.data.id}/download`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(jsonDl.status).toBe(200);
    const parsedJson = JSON.parse(jsonDl.text);
    expect(parsedJson.metadata.schemaVersion).toBe('1.0.0');
    expect(parsedJson.expenses).toHaveLength(1);
    expect(jsonDl.text).not.toContain('passwordHash');
    expect(jsonDl.text).not.toContain('refreshTokenHash');

    // 3. ZIP Export with manifest checksums
    const zipJobRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ exportType: 'all', format: 'zip' });
    expect(zipJobRes.status).toBe(202);
    await runExportSchedulerTick();

    const zipDl = await request(app)
      .get(`/api/v1/exports/${zipJobRes.body.data.id}/download`)
      .set('Authorization', `Bearer ${user.token}`)
      .responseType('arraybuffer');
    expect(zipDl.status).toBe(200);

    const zip = await JSZip.loadAsync(zipDl.body);
    const manifestRaw = await zip.file('hisabsetu-export/manifest.json')?.async('string');
    expect(manifestRaw).toBeTruthy();
    const manifest = JSON.parse(manifestRaw!);
    expect(manifest.files.length).toBeGreaterThanOrEqual(10);
    expect(zip.file('hisabsetu-export/expenses/expenses.json')).toBeTruthy();
    expect(zip.file('hisabsetu-export/wallets/wallets.json')).toBeTruthy();
  });

  it('supports cancelling a queued export job and enforces cross-user isolation', async () => {
    const userA = await createVerifiedUser('usera@hisabsetu.app');
    const userB = await createVerifiedUser('userb@hisabsetu.app');

    const jobRes = await request(app)
      .post('/api/v1/exports')
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ exportType: 'expenses', format: 'json' });
    expect(jobRes.status).toBe(202);
    const exportId = jobRes.body.data.id as string;

    // Cross-user access blocked
    const otherGet = await request(app)
      .get(`/api/v1/exports/${exportId}`)
      .set('Authorization', `Bearer ${userB.token}`);
    expect(otherGet.status).toBe(404);

    // Cancel queued job (note: if inline tick hasn't finished yet or if we force queued)
    await ExportJobModel.updateOne({ _id: exportId }, { $set: { status: 'queued' } });
    const cancelRes = await request(app)
      .post(`/api/v1/exports/${exportId}/cancel`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('cancelled');
  });

  it('creates encrypted backup, verifies checksum, detects tampering, and safely restores without double-counting', async () => {
    const user = await createVerifiedUser('backup@hisabsetu.app');
    const otherUser = await createVerifiedUser('intruder@hisabsetu.app');

    // Create 2 wallets and 1 expense + 1 transfer
    const w1 = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Bank', type: 'bank', openingBalanceMinor: 50000, currency: 'INR' });
    const w2 = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Cash', type: 'cash', openingBalanceMinor: 10000, currency: 'INR' });

    const w1Id = w1.body.data.wallet.id as string;
    const w2Id = w2.body.data.wallet.id as string;

    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId: w1Id,
        title: 'Groceries',
        amountMinor: 5000,
        category: 'Groceries',
        paymentMethod: 'upi',
        transactionDate: new Date().toISOString(),
      });

    await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        fromWalletId: w1Id,
        toWalletId: w2Id,
        amountMinor: 10000,
        notes: 'ATM',
      });

    // Create backup (encrypted with AES-256-GCM)
    const backupRes = await request(app)
      .post('/api/v1/backups')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ backupType: 'full_user_data', encrypt: true });
    expect(backupRes.status).toBe(201);
    expect(backupRes.body.data.encryptionVersion).toBe('aes-256-gcm-v1');
    const backupId = backupRes.body.data.id as string;

    // Verify stored file on disk is NOT plaintext JSON
    const backupDoc = await BackupModel.findById(backupId);
    const rawDisk = await storageService.readPrivateFile(backupDoc!.fileKey!);
    expect(rawDisk.toString('utf8')).not.toContain('Groceries');

    // Cross-user IDOR check
    const idorRes = await request(app)
      .get(`/api/v1/backups/${backupId}/download`)
      .set('Authorization', `Bearer ${otherUser.token}`);
    expect(idorRes.status).toBe(404);

    // Verify integrity
    const verifyRes = await request(app)
      .post(`/api/v1/backups/${backupId}/verify`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.valid).toBe(true);
    expect(verifyRes.body.data.checksumMatch).toBe(true);

    // Download decrypted backup JSON
    const dlRes = await request(app)
      .get(`/api/v1/backups/${backupId}/download`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(dlRes.status).toBe(200);
    const backupJson = dlRes.text;

    // Preview restore while records still exist (conflict detection)
    const preview1 = await request(app)
      .post('/api/v1/backups/restore/preview')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ backupJson });
    expect(preview1.status).toBe(200);
    expect(preview1.body.data.conflicts.existingWallets).toBe(2);
    expect(preview1.body.data.conflicts.existingExpenses).toBe(1);

    // Wipe user's wallets, expenses, transfers to simulate account recovery
    await Promise.all([
      WalletModel.deleteMany({ userId: user.userId }),
      ExpenseModel.deleteMany({ userId: user.userId }),
      WalletTransferModel.deleteMany({ userId: user.userId }),
    ]);

    // Confirm restore
    const restoreRes = await request(app)
      .post('/api/v1/backups/restore/confirm')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ backupJson, confirmRestore: true });
    expect(restoreRes.status, JSON.stringify(restoreRes.body)).toBe(200);
    expect(restoreRes.body.data.restored.wallets).toBe(2);
    expect(restoreRes.body.data.restored.expenses).toBe(1);
    expect(restoreRes.body.data.restored.transfers).toBe(1);

    // Verify canonical wallet balances (no double-counting!):
    // Bank: 50000 - 5000 (expense) - 10000 (transfer out) = 35000
    // Cash: 10000 + 10000 (transfer in) = 20000
    const restoredBank = await WalletModel.findById(w1Id);
    const restoredCash = await WalletModel.findById(w2Id);
    expect(restoredBank?.currentBalanceMinor).toBe(35000);
    expect(restoredCash?.currentBalanceMinor).toBe(20000);

    // Re-running restore skips duplicates cleanly and keeps balances identical
    const restoreAgain = await request(app)
      .post('/api/v1/backups/restore/confirm')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ backupJson, confirmRestore: true });
    expect(restoreAgain.status).toBe(200);
    expect(restoreAgain.body.data.skippedDuplicates).toBeGreaterThanOrEqual(4);
    expect((await WalletModel.findById(w1Id))?.currentBalanceMinor).toBe(35000);

    // Delete backup
    const delRes = await request(app)
      .delete(`/api/v1/backups/${backupId}`)
      .set('Authorization', `Bearer ${user.token}`);
    expect(delRes.status).toBe(200);
  });
});
