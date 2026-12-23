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
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { getPeriodBounds } from '../src/utils/timezone.js';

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
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

async function createAuthToken(email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName: 'Report User',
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

describe('Phase 4 Reports & Timezone Integration Tests', () => {
  it('computes exact Asia/Kolkata timezone boundaries without off-by-one-day errors', () => {
    // 2026-12-24 00:15 IST = 2026-12-23 18:45 UTC
    const istEarlyMorning = new Date('2026-12-23T18:45:00.000Z');
    const bounds = getPeriodBounds('today', 'Asia/Kolkata', istEarlyMorning);

    // 2026-12-24 00:00:00.000 IST = 2026-12-23T18:30:00.000Z
    expect(bounds.startDate.toISOString()).toBe('2026-12-23T18:30:00.000Z');
    // 2026-12-24 23:59:59.999 IST = 2026-12-24T18:29:59.999Z
    expect(bounds.endDate.toISOString()).toBe('2026-12-24T18:29:59.999Z');
  });

  it('generates daily, weekly, monthly, yearly, and custom filtered paginated reports', async () => {
    const token = await createAuthToken('rep@example.com');
    const walletRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Main Bank', type: 'bank', openingBalanceMinor: 2000000, currency: 'INR' });
    const walletId = walletRes.body.data.wallet.id as string;

    const today = new Date();
    const todayIso = today.toISOString();

    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletId,
        title: 'Team Lunch',
        amountMinor: 120000,
        category: 'Food & Dining',
        transactionDate: todayIso,
        paymentMethod: 'upi',
      });

    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${token}`)
      .send({
        walletId,
        title: 'Flight Ticket',
        amountMinor: 450000,
        category: 'Travel',
        transactionDate: todayIso,
        paymentMethod: 'credit_card',
      });

    for (const rt of ['daily', 'weekly', 'monthly', 'yearly'] as const) {
      const res = await request(app)
        .get(`/api/v1/reports?reportType=${rt}`)
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(200);
      expect(res.body.data.transactionCount).toBe(2);
      expect(res.body.data.totalsByCurrency[0].amountMinor).toBe(570000);
    }

    // Filtered report (category + paymentMethod + minAmountMinor + pagination)
    const filtered = await request(app)
      .get(
        `/api/v1/reports?reportType=monthly&category=Travel&paymentMethod=credit_card&minAmountMinor=400000&page=1&limit=1`
      )
      .set('Authorization', `Bearer ${token}`);
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.transactionCount).toBe(1);
    expect(filtered.body.data.expenses.items[0].title).toBe('Flight Ticket');

    // Empty custom period in past
    const empty = await request(app)
      .get('/api/v1/reports?reportType=custom&startDate=2020-01-01&endDate=2020-01-31')
      .set('Authorization', `Bearer ${token}`);
    expect(empty.status).toBe(200);
    expect(empty.body.data.transactionCount).toBe(0);
    expect(empty.body.data.totalsByCurrency).toEqual([]);

    // Invalid date range rejected
    const invalid = await request(app)
      .get('/api/v1/reports?reportType=custom&startDate=2026-12-31&endDate=2026-01-01')
      .set('Authorization', `Bearer ${token}`);
    expect(invalid.status).toBe(400);
  });
});
