import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  GroupSettlementModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

async function createAuthedUser(email: string, fullName: string) {
  const reg = await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  expect(reg.status).toBe(201);
  const verify = await request(app).post('/api/v1/auth/verify-email').send({
    email,
    otp: lastOtp,
  });
  expect(verify.status).toBe(200);
  const login = await request(app).post('/api/v1/auth/login').send({
    email,
    password: 'StrongPassword123!',
  });
  expect(login.status).toBe(200);
  return {
    token: login.body.data.accessToken as string,
    userId: login.body.data.user.id as string,
    fullName,
  };
}

describe('Multi-Payer & Selectable Participants Group Expenses', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());

    vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
      lastOtp = params.otp;
      return { sent: true, providerMessageId: 'mock-otp' };
    });
    vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({
      sent: true,
      providerMessageId: 'mock-welcome',
    });
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      UserProfileModel.deleteMany({}),
      SessionModel.deleteMany({}),
      EmailOtpModel.deleteMany({}),
      WalletModel.deleteMany({}),
      GroupModel.deleteMany({}),
      GroupMemberModel.deleteMany({}),
      GroupExpenseModel.deleteMany({}),
      GroupSettlementModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it('handles 3 payers paying ₹1,000 / ₹2,000 / ₹5,000 split equally among 7 of 10 members, with payer-only & participant-only roles', async () => {
    // Create 10 members
    const members = [];
    for (let i = 0; i < 10; i++) {
      members.push(await createAuthedUser(`m${i}@hisabsetu.app`, `Member ${i}`));
    }
    const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = members;

    // Create personal wallet for m0 to prove group expenses never touch personal wallets
    const wRes = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${m0.token}`)
      .send({ name: 'Cash', type: 'cash', openingBalanceMinor: 1000000, currency: 'INR' });
    const walletId = wRes.body.data.wallet.id as string;

    const grpRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${m0.token}`)
      .send({ name: 'Big Dinner Group', category: 'friends', currency: 'INR' });
    expect(grpRes.status).toBe(201);
    const groupId = grpRes.body.data.group.id as string;

    // Add remaining 9 members as active members
    await GroupMemberModel.insertMany(
      members.slice(1).map((m) => ({
        groupId,
        userId: m.userId,
        role: 'member',
        status: 'active',
        invitedByUserId: m0.userId,
        joinedAt: new Date(),
      }))
    );

    // Payers: m0 pays ₹1,000 (NOT participant), m1 pays ₹2,000 (participant), m2 pays ₹5,000 (participant)
    // Participants (7 of 10): m1, m2, m3, m4, m5, m6, m7 (m0, m8, m9 excluded!)
    const expRes = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${m0.token}`)
      .send({
        title: 'Group Dinner',
        totalAmountMinor: 800000, // ₹8,000.00
        payers: [
          { userId: m0.userId, paidMinor: 100000 }, // ₹1,000 (payer only)
          { userId: m1.userId, paidMinor: 200000 }, // ₹2,000 (payer + participant)
          { userId: m2.userId, paidMinor: 500000 }, // ₹5,000 (payer + participant)
        ],
        category: 'Food & Dining',
        expenseDate: '2026-12-24',
        splitMethod: 'equal',
        participants: [m1, m2, m3, m4, m5, m6, m7].map((m) => ({ userId: m.userId })),
      });
    expect(expRes.status).toBe(201);
    expect(expRes.body.data.expense.payers).toHaveLength(3);
    expect(expRes.body.data.expense.splits).toHaveLength(7);

    // Deterministic remainder allocation sums to EXACT ₹8,000 (800000 minor)
    const splitSum = expRes.body.data.expense.splits.reduce(
      (acc: number, s: { shareMinor: number }) => acc + s.shareMinor,
      0
    );
    expect(splitSum).toBe(800000);

    // Check balances invariant and individual roles
    const sumRes = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${m0.token}`);
    expect(sumRes.status).toBe(200);
    const balances: Array<{
      userId: string;
      totalPaidMinor: number;
      totalShareMinor: number;
      netBalanceMinor: number;
    }> = sumRes.body.data.balances;

    const netSum = balances.reduce((acc, b) => acc + b.netBalanceMinor, 0);
    expect(netSum).toBe(0);

    const b0 = balances.find((b) => b.userId === m0.userId)!;
    expect(b0.totalPaidMinor).toBe(100000);
    expect(b0.totalShareMinor).toBe(0); // payer NOT participant
    expect(b0.netBalanceMinor).toBe(100000);

    const b1 = balances.find((b) => b.userId === m1.userId)!;
    expect(b1.totalPaidMinor).toBe(200000);
    expect(b1.totalShareMinor).toBe(114286); // Math.floor(800000/7)+1 = 114286
    expect(b1.netBalanceMinor).toBe(200000 - 114286);

    const b3 = balances.find((b) => b.userId === m3.userId)!;
    expect(b3.totalPaidMinor).toBe(0); // participant NOT payer
    expect(b3.totalShareMinor).toBe(114286);
    expect(b3.netBalanceMinor).toBe(-114286);

    const b8 = balances.find((b) => b.userId === m8.userId)!;
    expect(b8.totalPaidMinor).toBe(0);
    expect(b8.totalShareMinor).toBe(0);
    expect(b8.netBalanceMinor).toBe(0);

    // Personal wallet balance untouched
    const walletCheck = await request(app)
      .get(`/api/v1/wallets/${walletId}`)
      .set('Authorization', `Bearer ${m0.token}`);
    expect(walletCheck.body.data.wallet.currentBalanceMinor).toBe(1000000);

    // Edit expense to Custom (exact) split with 2 payers
    const expenseId = expRes.body.data.expense.id as string;
    const editRes = await request(app)
      .patch(`/api/v1/groups/${groupId}/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${m0.token}`)
      .send({
        totalAmountMinor: 500000,
        payers: [
          { userId: m0.userId, paidMinor: 200000 },
          { userId: m1.userId, paidMinor: 300000 },
        ],
        splitMethod: 'exact',
        participants: [
          { userId: m1.userId, exactMinor: 200000 },
          { userId: m2.userId, exactMinor: 300000 },
        ],
      });
    expect(editRes.status).toBe(200);

    const balAfterEdit = await request(app)
      .get(`/api/v1/groups/${groupId}/balances`)
      .set('Authorization', `Bearer ${m0.token}`);
    const eSum = balAfterEdit.body.data.balances.reduce(
      (acc: number, b: { netBalanceMinor: number }) => acc + b.netBalanceMinor,
      0
    );
    expect(eSum).toBe(0);
    expect(
      balAfterEdit.body.data.balances.find((b: { userId: string }) => b.userId === m0.userId)
        .netBalanceMinor
    ).toBe(200000);

    // Delete expense -> all balances return to 0
    const delRes = await request(app)
      .delete(`/api/v1/groups/${groupId}/expenses/${expenseId}`)
      .set('Authorization', `Bearer ${m0.token}`);
    expect(delRes.status).toBe(200);

    const balAfterDel = await request(app)
      .get(`/api/v1/groups/${groupId}/balances`)
      .set('Authorization', `Bearer ${m0.token}`);
    for (const b of balAfterDel.body.data.balances) {
      expect(b.netBalanceMinor).toBe(0);
    }
  });

  it('rejects payer mismatch, share mismatch, supports percentage split, and keeps legacy single-payer records compatible', async () => {
    const a = await createAuthedUser('a@hisabsetu.app', 'Alice');
    const b = await createAuthedUser('b@hisabsetu.app', 'Bob');
    const c = await createAuthedUser('c@hisabsetu.app', 'Charlie');

    const grpRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${a.token}`)
      .send({ name: 'Validation Trip', category: 'trip', currency: 'INR' });
    const groupId = grpRes.body.data.group.id as string;

    await GroupMemberModel.insertMany([
      { groupId, userId: b.userId, role: 'member', status: 'active', invitedByUserId: a.userId, joinedAt: new Date() },
      { groupId, userId: c.userId, role: 'member', status: 'active', invitedByUserId: a.userId, joinedAt: new Date() },
    ]);

    // Payer contribution mismatch
    const badPayers = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({
        title: 'Bad Payers',
        totalAmountMinor: 10000,
        payers: [
          { userId: a.userId, paidMinor: 3000 },
          { userId: b.userId, paidMinor: 4000 },
        ],
        category: 'Other',
        expenseDate: '2026-12-24',
        splitMethod: 'equal',
        participants: [{ userId: a.userId }, { userId: b.userId }],
      });
    expect(badPayers.status).toBe(400);

    // Participant share total mismatch (Custom / exact)
    const badShares = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({
        title: 'Bad Shares',
        totalAmountMinor: 10000,
        payers: [{ userId: a.userId, paidMinor: 10000 }],
        category: 'Other',
        expenseDate: '2026-12-24',
        splitMethod: 'exact',
        participants: [
          { userId: a.userId, exactMinor: 4000 },
          { userId: b.userId, exactMinor: 4000 },
        ],
      });
    expect(badShares.status).toBe(400);

    // Percentage split among 2 selected participants only (c excluded)
    const pctRes = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${a.token}`)
      .send({
        title: 'Pct Split',
        totalAmountMinor: 10000,
        payers: [
          { userId: a.userId, paidMinor: 6000 },
          { userId: b.userId, paidMinor: 4000 },
        ],
        category: 'Other',
        expenseDate: '2026-12-24',
        splitMethod: 'percentage',
        participants: [
          { userId: a.userId, percentage: 70 },
          { userId: b.userId, percentage: 30 },
        ],
      });
    expect(pctRes.status).toBe(201);

    // Legacy single-payer document with NO `payers` field
    await GroupExpenseModel.create({
      groupId,
      createdByUserId: c.userId,
      paidByUserId: c.userId,
      title: 'Legacy Single Payer',
      totalAmountMinor: 5000,
      currency: 'INR',
      category: 'Other',
      expenseDate: new Date('2026-11-01'),
      splitMethod: 'equal',
      splits: [
        { userId: c.userId, shareMinor: 2500 },
        { userId: a.userId, shareMinor: 2500 },
      ],
      isDeleted: false,
    });

    const balRes = await request(app)
      .get(`/api/v1/groups/${groupId}/balances`)
      .set('Authorization', `Bearer ${a.token}`);
    expect(balRes.status).toBe(200);
    const balC = balRes.body.data.balances.find((x: { userId: string }) => x.userId === c.userId);
    expect(balC.totalPaidMinor).toBe(5000);
    expect(balC.netBalanceMinor).toBe(2500);
  });
});
