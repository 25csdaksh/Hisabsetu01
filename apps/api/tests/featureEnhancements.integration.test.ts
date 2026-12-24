import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
  ExpenseModel,
  GroupExpenseModel,
  GroupInvitationModel,
  GroupMemberModel,
  GroupModel,
  NotificationModel,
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
  };
}

describe('Feature Enhancements Integration Tests', () => {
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
      WalletTransferModel.deleteMany({}),
      ExpenseModel.deleteMany({}),
      GroupModel.deleteMany({}),
      GroupMemberModel.deleteMany({}),
      GroupInvitationModel.deleteMany({}),
      GroupExpenseModel.deleteMany({}),
      NotificationModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it('delivers in-app group invitations even when Brevo fails, supports accept/decline/expiry, and blocks unauthorized access', async () => {
    vi.spyOn(emailService, 'sendGroupInvitationEmail').mockRejectedValueOnce(
      new Error('Brevo service down')
    );

    const admin = await createAuthedUser('admin@hisabsetu.app', 'Admin User');
    const invitee = await createAuthedUser('invitee@hisabsetu.app', 'Invitee User');
    const stranger = await createAuthedUser('stranger@hisabsetu.app', 'Stranger User');

    const grpRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Weekend Trip', category: 'trip', currency: 'INR' });
    expect(grpRes.status).toBe(201);
    const groupId = grpRes.body.data.group.id as string;

    // Invite registered user while Brevo throws
    const invRes = await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ email: 'invitee@hisabsetu.app' });
    expect(invRes.status).toBe(201);
    expect(invRes.body.data.emailSent).toBe(false);
    const invId = invRes.body.data.invitation.id as string;

    const savedInv = await GroupInvitationModel.findById(invId).lean();
    expect(savedInv?.status).toBe('pending');
    expect(savedInv?.emailStatus).toBe('failed');

    // Duplicate invitation blocked
    const dupRes = await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ email: 'invitee@hisabsetu.app' });
    expect(dupRes.status).toBe(409);

    // In-app notification exists for invitee without leaking raw token
    const notifRes = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${invitee.token}`);
    expect(notifRes.status).toBe(200);
    const invNotif = notifRes.body.data.items.find(
      (n: { type: string }) => n.type === 'group_invitation'
    );
    expect(invNotif).toBeTruthy();
    expect(invNotif.title).toBe('Group Invitation');
    expect(invNotif.metadata.invitationId).toBe(invId);
    expect(invNotif.metadata.token).toBeUndefined();

    // Stranger cannot accept invitee's invitation
    const unauthAccept = await request(app)
      .post(`/api/v1/invitations/id/${invId}/accept`)
      .set('Authorization', `Bearer ${stranger.token}`);
    expect(unauthAccept.status).toBe(403);

    // Invitee accepts directly via invitationId
    const acceptRes = await request(app)
      .post(`/api/v1/invitations/id/${invId}/accept`)
      .set('Authorization', `Bearer ${invitee.token}`);
    expect(acceptRes.status).toBe(200);
    expect(acceptRes.body.data.groupId).toBe(groupId);

    const afterNotif = await NotificationModel.findById(invNotif.id).lean();
    expect(afterNotif?.isRead).toBe(true);
    expect((afterNotif?.metadata as Record<string, unknown>)?.status).toBe('accepted');

    // Decline flow on second group
    const grp2 = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Office Lunch', category: 'office', currency: 'INR' });
    const grp2Id = grp2.body.data.group.id as string;

    const inv2 = await request(app)
      .post(`/api/v1/groups/${grp2Id}/invitations`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ email: 'invitee@hisabsetu.app' });
    const inv2Id = inv2.body.data.invitation.id as string;

    const declineRes = await request(app)
      .post(`/api/v1/invitations/id/${inv2Id}/decline`)
      .set('Authorization', `Bearer ${invitee.token}`);
    expect(declineRes.status).toBe(200);

    // Cannot accept declined invitation
    const acceptDeclined = await request(app)
      .post(`/api/v1/invitations/id/${inv2Id}/accept`)
      .set('Authorization', `Bearer ${invitee.token}`);
    expect(acceptDeclined.status).toBe(400);

    // Non-registered user email invitation remains functional
    const extInv = await request(app)
      .post(`/api/v1/groups/${grp2Id}/invitations`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ email: 'newperson@example.com' });
    expect(extInv.status).toBe(201);
  });

  it('blocks new shares group expenses, allows custom (exact), and keeps historical shares readable', async () => {
    const admin = await createAuthedUser('split@hisabsetu.app', 'Split Admin');
    const grpRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ name: 'Flatmates', category: 'roommates', currency: 'INR' });
    const groupId = grpRes.body.data.group.id as string;

    // New shares expense rejected
    const sharesRes = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Blocked Shares Expense',
        totalAmountMinor: 10000,
        paidByUserId: admin.userId,
        category: 'Other',
        expenseDate: '2026-12-20',
        splitMethod: 'shares',
        participants: [{ userId: admin.userId, shares: 1 }],
      });
    expect(sharesRes.status).toBe(400);

    // New exact (Custom) expense accepted
    const exactRes = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Custom Split Dinner',
        totalAmountMinor: 50000,
        paidByUserId: admin.userId,
        category: 'Food & Dining',
        expenseDate: '2026-12-20',
        splitMethod: 'exact',
        participants: [{ userId: admin.userId, exactMinor: 50000 }],
      });
    expect(exactRes.status).toBe(201);

    // Historical shares record in DB remains readable
    await GroupExpenseModel.create({
      groupId,
      createdByUserId: admin.userId,
      paidByUserId: admin.userId,
      title: 'Legacy Shares Expense',
      totalAmountMinor: 20000,
      currency: 'INR',
      category: 'Utilities',
      expenseDate: new Date('2026-11-01'),
      splitMethod: 'shares',
      participants: [{ userId: admin.userId, shareMinor: 20000, shares: 1 }],
      isDeleted: false,
    });

    const listRes = await request(app)
      .get(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${admin.token}`);
    expect(listRes.status).toBe(200);
    const methods = listRes.body.data.items.map((e: { splitMethod: string }) => e.splitMethod);
    expect(methods).toContain('shares');
    expect(methods).toContain('exact');
  });

  it('merges categories across multiple wallets, enforces multi-currency safety, excludes transfers/deleted, and preserves expense metadata', async () => {
    const user = await createAuthedUser('analytics@hisabsetu.app', 'Analytics User');

    const wCash = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Cash Wallet', type: 'cash', openingBalanceMinor: 500000, currency: 'INR', color: '#10B981' });
    const wBank = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Bank Wallet', type: 'bank', openingBalanceMinor: 500000, currency: 'INR', color: '#2563EB' });
    const wSavings = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Savings Wallet', type: 'digital_wallet', openingBalanceMinor: 500000, currency: 'INR', color: '#9333EA' });
    const wUsd = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'USD Travel', type: 'bank', openingBalanceMinor: 50000, currency: 'USD', color: '#F59E0B' });

    const cashId = wCash.body.data.wallet.id as string;
    const bankId = wBank.body.data.wallet.id as string;
    const savingsId = wSavings.body.data.wallet.id as string;
    const usdId = wUsd.body.data.wallet.id as string;

    // Dashboard returns all 4 wallets (not capped at 3)
    const overviewRes = await request(app)
      .get('/api/v1/dashboard/wallet-overview?preset=this_month')
      .set('Authorization', `Bearer ${user.token}`);
    expect(overviewRes.status).toBe(200);
    expect(overviewRes.body.data.wallets.length).toBe(4);

    // Create Food expenses across 3 INR wallets with full metadata
    const e1 = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId: cashId,
        title: 'Cash Lunch',
        amountMinor: 50000,
        category: 'Food & Dining',
        transactionDate: '2026-12-10',
        transactionTime: '13:30',
        description: 'Office lunch summary',
        notes: 'Split bill later',
        tags: ['office', 'lunch'],
        location: 'Ahmedabad',
        paymentMethod: 'cash',
      });
    expect(e1.status).toBe(201);
    expect(e1.body.data.expense.notes).toBe('Split bill later');
    expect(e1.body.data.expense.tags).toEqual(['office', 'lunch']);
    expect(e1.body.data.expense.transactionTime).toBe('13:30');
    expect(e1.body.data.expense.location).toBe('Ahmedabad');

    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId: bankId,
        title: 'Bank Dinner',
        amountMinor: 30000,
        category: 'Food & Dining',
        transactionDate: '2026-12-11',
        paymentMethod: 'upi',
      });
    await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId: savingsId,
        title: 'Savings Snacks',
        amountMinor: 20000,
        category: 'Food & Dining',
        transactionDate: '2026-12-12',
        paymentMethod: 'digital_wallet',
      });

    // Transfer between wallets (MUST be excluded from analytics)
    await request(app)
      .post('/api/v1/wallet-transfers')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ fromWalletId: bankId, toWalletId: cashId, amountMinor: 100000 });

    // Deleted expense (MUST be excluded from analytics)
    const delExp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId: cashId,
        title: 'Deleted Item',
        amountMinor: 99900,
        category: 'Shopping',
        transactionDate: '2026-12-12',
        paymentMethod: 'cash',
      });
    await request(app)
      .delete(`/api/v1/expenses/${delExp.body.data.expense.id}`)
      .set('Authorization', `Bearer ${user.token}`);

    // Merged multi-wallet analytics for the 3 INR wallets
    const mergedRes = await request(app)
      .get(
        `/api/v1/dashboard/wallet-analytics?walletIds=${cashId},${bankId},${savingsId}&preset=custom&startDate=2026-12-01&endDate=2026-12-31`
      )
      .set('Authorization', `Bearer ${user.token}`);
    expect(mergedRes.status).toBe(200);
    expect(mergedRes.body.data.requiresCurrencySelection).toBe(false);
    expect(mergedRes.body.data.totalExpensesMinor).toBe(100000); // 500 + 300 + 200 = 1000
    expect(mergedRes.body.data.categoryBreakdown).toHaveLength(1); // ONE merged Food category!
    expect(mergedRes.body.data.categoryBreakdown[0].category).toBe('Food & Dining');
    expect(mergedRes.body.data.categoryBreakdown[0].totalMinor).toBe(100000);
    expect(mergedRes.body.data.categoryBreakdown[0].walletBreakdown).toHaveLength(3);

    // Mixed-currency selection MUST NOT combine INR + USD
    const mixedRes = await request(app)
      .get(
        `/api/v1/dashboard/wallet-analytics?walletIds=${cashId},${usdId}&preset=custom&startDate=2026-12-01&endDate=2026-12-31`
      )
      .set('Authorization', `Bearer ${user.token}`);
    expect(mixedRes.status).toBe(200);
    expect(mixedRes.body.data.requiresCurrencySelection).toBe(true);
    expect(mixedRes.body.data.availableCurrencies).toEqual(['INR', 'USD']);
    expect(mixedRes.body.data.totalExpensesMinor).toBe(0);
  });
});
