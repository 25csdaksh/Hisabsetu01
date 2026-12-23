import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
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
    return { sent: true };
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
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

async function createAuthToken(email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName: 'Dash User',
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

describe('Phase 4 Dashboard Analytics Integration Tests', () => {
  it('computes accurate multi-currency KPIs, excludes transfers & archived wallets, and isolates users', async () => {
    const token1 = await createAuthToken('dash1@example.com');
    const token2 = await createAuthToken('dash2@example.com');

    // User 1 wallets: Cash (₹5,000), Bank (₹10,000), USD Wallet ($100), Archived (₹2,000 -> 0 after archive)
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
    const archived = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token1}`)
      .send({ name: 'Old', type: 'cash', openingBalanceMinor: 0, currency: 'INR' });

    const cashId = cash.body.data.wallet.id as string;
    const bankId = bank.body.data.wallet.id as string;
    const usdId = usd.body.data.wallet.id as string;
    const archivedId = archived.body.data.wallet.id as string;

    await request(app)
      .patch(`/api/v1/wallets/${archivedId}/archive`)
      .set('Authorization', `Bearer ${token1}`);

    // User 2 wallet + expense (must never leak to User 1)
    const u2w = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token2}`)
      .send({ name: 'U2 Cash', type: 'cash', openingBalanceMinor: 900000, currency: 'INR' });
    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token2}`)
      .send({
        walletId: u2w.body.data.wallet.id,
        title: 'U2 Expense',
        amountMinor: 99000,
        category: 'Shopping',
        transactionDate: new Date().toISOString(),
        paymentMethod: 'cash',
      });

    // User 1 transfer ₹2,000 from Cash to Bank (must NOT count as expense)
    await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${token1}`)
      .send({ fromWalletId: cashId, toWalletId: bankId, amountMinor: 200000 });

    // User 1 expenses today: ₹500 Food (UPI) + ₹300 Transport (Cash) + $20 Software (USD)
    const nowIso = new Date().toISOString();
    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        walletId: bankId,
        title: 'Lunch',
        amountMinor: 50000,
        category: 'Food & Dining',
        transactionDate: nowIso,
        paymentMethod: 'upi',
      });
    const expToEdit = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        walletId: cashId,
        title: 'Cab',
        amountMinor: 20000,
        category: 'Transportation',
        transactionDate: nowIso,
        paymentMethod: 'cash',
      });
    // Edit Cab from ₹200 to ₹300
    await request(app)
      .patch(`/api/v1/expenses/${expToEdit.body.data.expense.id}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ amountMinor: 30000 });

    // Deleted expense (must be excluded)
    const expToDelete = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        walletId: cashId,
        title: 'Deleted Item',
        amountMinor: 10000,
        category: 'Other',
        transactionDate: nowIso,
        paymentMethod: 'cash',
      });
    await request(app)
      .delete(`/api/v1/expenses/${expToDelete.body.data.expense.id}`)
      .set('Authorization', `Bearer ${token1}`);

    // USD Expense ($20 = 2000 cents)
    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        walletId: usdId,
        title: 'Cloud Hosting',
        amountMinor: 2000,
        category: 'Mobile & Internet',
        transactionDate: nowIso,
        paymentMethod: 'credit_card',
      });

    // Overview check
    const overviewRes = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${token1}`);
    expect(overviewRes.status).toBe(200);

    const ov = overviewRes.body.data;
    expect(ov.activeWalletsCount).toBe(3);
    expect(ov.totalTransactionsCount).toBe(3);

    // INR wallet balance: 1,500,000 - 80,000 = 1,420,000; USD: 10,000 - 2,000 = 8,000
    const inrBal = ov.walletBalancesByCurrency.find((b: { currency: string }) => b.currency === 'INR');
    const usdBal = ov.walletBalancesByCurrency.find((b: { currency: string }) => b.currency === 'USD');
    expect(inrBal.amountMinor).toBe(1420000);
    expect(usdBal.amountMinor).toBe(8000);

    // Today INR = 80,000, Today USD = 2,000
    const inrToday = ov.todayExpensesByCurrency.find((b: { currency: string }) => b.currency === 'INR');
    const usdToday = ov.todayExpensesByCurrency.find((b: { currency: string }) => b.currency === 'USD');
    expect(inrToday.amountMinor).toBe(80000);
    expect(usdToday.amountMinor).toBe(2000);

    // Division by zero handling when previous month has 0 spending
    const inrComp = ov.periodComparison.find((c: { currency: string }) => c.currency === 'INR');
    expect(inrComp.trend).toBe('no_previous_data');
    expect(inrComp.percentageChange).toBeNull();

    // Category, Payment, Wallet, Trend, Recent endpoints
    const [trend, cats, wallets, payments, recent] = await Promise.all([
      request(app)
        .get('/api/v1/dashboard/expense-trend?preset=this_month&granularity=daily')
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get('/api/v1/dashboard/category-breakdown?preset=this_month')
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get('/api/v1/dashboard/wallet-overview?preset=this_month')
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get('/api/v1/dashboard/payment-breakdown?preset=this_month')
        .set('Authorization', `Bearer ${token1}`),
      request(app)
        .get('/api/v1/dashboard/recent-transactions?limit=10')
        .set('Authorization', `Bearer ${token1}`),
    ]);

    expect(trend.status).toBe(200);
    expect(trend.body.data.points.length).toBeGreaterThanOrEqual(2);
    expect(cats.status).toBe(200);
    expect(cats.body.data.items).toHaveLength(3);
    expect(wallets.status).toBe(200);
    // Bank wallet spent = 50,000 (transfer NOT counted as expense!)
    const bankStat = wallets.body.data.wallets.find((w: { id: string }) => w.id === bankId);
    expect(bankStat.totalExpensesMinor).toBe(50000);
    expect(payments.status).toBe(200);
    expect(recent.status).toBe(200);
    expect(recent.body.data.items).toHaveLength(4); // 3 expenses + 1 transfer
  });
});
