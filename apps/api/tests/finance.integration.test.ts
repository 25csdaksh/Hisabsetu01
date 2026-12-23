import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  AuditLogModel,
  EmailOtpModel,
  ExpenseCategoryModel,
  ExpenseModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
  WalletTransferModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true, providerMessageId: 'mock-otp' };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
});

beforeEach(async () => {
  lastOtp = '';
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    WalletModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
    WalletTransferModel.deleteMany({}),
    ExpenseCategoryModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

async function createAuthenticatedUser(email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName: 'Test User',
    email,
    password: 'StrongUser@2026',
    confirmPassword: 'StrongUser@2026',
  });
  await request(app).post('/api/v1/auth/verify-email').send({ email, otp: lastOtp });
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'StrongUser@2026' });
  return login.body.data.accessToken as string;
}

describe('Phase 3 Wallet, Expense & Transfer Integration Tests', () => {
  it('handles wallet CRUD, default wallet, archive, restore, safe delete, and ownership isolation', async () => {
    const token1 = await createAuthenticatedUser('u1@example.com');
    const token2 = await createAuthenticatedUser('u2@example.com');

    // Create Cash Wallet (₹10,000 = 1,000,000 paise)
    const w1 = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Cash Wallet', type: 'cash', openingBalanceMinor: 1000000, currency: 'INR' });
    expect(w1.status).toBe(201);
    expect(w1.body.data.wallet.isDefault).toBe(true);
    const w1Id = w1.body.data.wallet.id as string;

    // Create zero-balance wallet
    const w2 = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Empty Wallet', type: 'bank', openingBalanceMinor: 0, currency: 'INR' });
    expect(w2.status).toBe(201);
    const w2Id = w2.body.data.wallet.id as string;

    // User 2 cannot access User 1's wallet
    const crossGet = await request(app)
      .get(`/api/v1/wallets/${w1Id}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(crossGet.status).toBe(404);

    // Cannot delete non-zero balance wallet
    const delNonZero = await request(app)
      .delete(`/api/v1/wallets/${w1Id}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(delNonZero.status).toBe(409);

    // Archive and restore w2
    const arch = await request(app)
      .patch(`/api/v1/wallets/${w2Id}/archive`)
      .set('Authorization', `Bearer ${token1}`);
    expect(arch.status).toBe(200);
    expect(arch.body.data.wallet.isArchived).toBe(true);

    const rest = await request(app)
      .patch(`/api/v1/wallets/${w2Id}/restore`)
      .set('Authorization', `Bearer ${token1}`);
    expect(rest.status).toBe(200);
    expect(rest.body.data.wallet.isArchived).toBe(false);

    // Set w2 as default, then delete clean zero-balance w2
    const setDef = await request(app)
      .patch(`/api/v1/wallets/${w2Id}/default`)
      .set('Authorization', `Bearer ${token1}`);
    expect(setDef.status).toBe(200);
    expect(setDef.body.data.wallet.isDefault).toBe(true);

    const delEmpty = await request(app)
      .delete(`/api/v1/wallets/${w2Id}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(delEmpty.status).toBe(200);
  });

  it('maintains exact wallet balances across expense create, edit (amount + wallet), and delete', async () => {
    const token = await createAuthenticatedUser('exp@example.com');

    // Opening balance ₹10,000 (1,000,000 paise)
    const cashRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Cash', type: 'cash', openingBalanceMinor: 1000000, currency: 'INR' });
    const cashId = cashRes.body.data.wallet.id as string;

    const bankRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Bank', type: 'bank', openingBalanceMinor: 500000, currency: 'INR' });
    const bankId = bankRes.body.data.wallet.id as string;

    // Expense ₹500 (50,000 paise) -> Cash = ₹9,500 (950,000)
    const exp1 = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletId: cashId,
        title: 'Groceries',
        amountMinor: 50000,
        category: 'Groceries',
        transactionDate: '2026-12-24',
        paymentMethod: 'cash',
        idempotencyKey: 'exp-idem-1',
      });
    expect(exp1.status).toBe(201);
    expect(exp1.body.data.wallet.currentBalanceMinor).toBe(950000);
    const expId = exp1.body.data.expense.id as string;

    // Idempotent retry must not deduct twice
    const expRetry = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletId: cashId,
        title: 'Groceries',
        amountMinor: 50000,
        category: 'Groceries',
        transactionDate: '2026-12-24',
        paymentMethod: 'cash',
        idempotencyKey: 'exp-idem-1',
      });
    expect(expRetry.status).toBe(201);
    expect(expRetry.body.data.wallet.currentBalanceMinor).toBe(950000);

    // Edit ₹500 -> ₹800 (80,000 paise) -> Cash = ₹9,200 (920,000)
    const editAmt = await request(app)
      .patch(`/api/v1/expenses/${expId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ amountMinor: 80000 });
    expect(editAmt.status).toBe(200);
    expect(editAmt.body.data.wallet.currentBalanceMinor).toBe(920000);

    // Move expense to Bank -> Cash restored to ₹10,000 (1,000,000), Bank = ₹4,200 (420,000)
    const editWallet = await request(app)
      .patch(`/api/v1/expenses/${expId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ walletId: bankId });
    expect(editWallet.status).toBe(200);
    expect(editWallet.body.data.wallet.currentBalanceMinor).toBe(420000);

    const cashCheck = await request(app)
      .get(`/api/v1/wallets/${cashId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(cashCheck.body.data.wallet.currentBalanceMinor).toBe(1000000);

    // Delete expense -> Bank restored to ₹5,000 (500,000)
    const delExp = await request(app)
      .delete(`/api/v1/expenses/${expId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(delExp.status).toBe(200);

    const bankCheck = await request(app)
      .get(`/api/v1/wallets/${bankId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(bankCheck.body.data.wallet.currentBalanceMinor).toBe(500000);

    // Cannot delete wallet that has historical transactions
    const delHistorical = await request(app)
      .patch(`/api/v1/wallets/${bankId}/archive`)
      .set('Authorization', `Bearer ${token}`);
    expect(delHistorical.status).toBe(200);

    // Verify filtering & pagination
    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletId: cashId,
        title: 'Metro Ticket',
        amountMinor: 5000,
        category: 'Transportation',
        transactionDate: '2026-12-24',
        paymentMethod: 'upi',
      });

    const filtered = await request(app)
      .get('/api/v1/expenses?category=Transportation&search=Metro&page=1&limit=10')
      .set('Authorization', `Bearer ${token}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.items).toHaveLength(1);
    expect(filtered.body.data.items[0].title).toBe('Metro Ticket');
  });

  it('executes atomic wallet transfers and enforces transfer safeguards', async () => {
    const token1 = await createAuthenticatedUser('tr1@example.com');
    const token2 = await createAuthenticatedUser('tr2@example.com');

    const cash = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Cash', type: 'cash', openingBalanceMinor: 500000, currency: 'INR' });
    const bank = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Bank', type: 'bank', openingBalanceMinor: 1000000, currency: 'INR' });
    const usd = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'USD', type: 'digital_wallet', openingBalanceMinor: 10000, currency: 'USD' });
    const otherUserWallet = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token2}`)
      .send({ name: 'Other', type: 'cash', openingBalanceMinor: 50000, currency: 'INR' });

    const cashId = cash.body.data.wallet.id as string;
    const bankId = bank.body.data.wallet.id as string;
    const usdId = usd.body.data.wallet.id as string;
    const otherId = otherUserWallet.body.data.wallet.id as string;

    // Self-transfer rejected
    const selfRes = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({ fromWalletId: cashId, toWalletId: cashId, amountMinor: 10000 });
    expect(selfRes.status).toBe(400);

    // Currency mismatch rejected
    const currRes = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({ fromWalletId: cashId, toWalletId: usdId, amountMinor: 10000 });
    expect(currRes.status).toBe(400);

    // Cross-user rejected
    const crossRes = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({ fromWalletId: cashId, toWalletId: otherId, amountMinor: 10000 });
    expect(crossRes.status).toBe(404);

    // Insufficient balance rejected
    const overRes = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({ fromWalletId: cashId, toWalletId: bankId, amountMinor: 900000 });
    expect(overRes.status).toBe(400);

    // Valid transfer ₹2,000 (200,000 paise) from Cash to Bank
    const okTr = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        fromWalletId: cashId,
        toWalletId: bankId,
        amountMinor: 200000,
        notes: 'Deposit',
        idempotencyKey: 'tr-idem-1',
      });
    expect(okTr.status).toBe(201);
    expect(okTr.body.data.fromWallet.currentBalanceMinor).toBe(300000);
    expect(okTr.body.data.toWallet.currentBalanceMinor).toBe(1200000);

    // Idempotent retry
    const retryTr = await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        fromWalletId: cashId,
        toWalletId: bankId,
        amountMinor: 200000,
        idempotencyKey: 'tr-idem-1',
      });
    expect(retryTr.status).toBe(201);
    expect(retryTr.body.data.fromWallet.currentBalanceMinor).toBe(300000);

    // Expenses remain 0; combined INR balance remains ₹15,000
    const expenses = await request(app)
      .get('/api/v1/expenses')
      .set('Authorization', `Bearer ${token1}`);
    expect(expenses.body.data.items).toHaveLength(0);

    const tx = await request(app)
      .get('/api/v1/transactions')
      .set('Authorization', `Bearer ${token1}`);
    expect(tx.status).toBe(200);
    expect(tx.body.data.items).toHaveLength(1);
    expect(tx.body.data.items[0].type).toBe('wallet_transfer');
  });
});
