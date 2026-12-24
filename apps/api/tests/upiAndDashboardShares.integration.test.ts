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

async function createUser(fullName: string, email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password: 'StrongUser@2026',
    confirmPassword: 'StrongUser@2026',
  });
  await request(app).post('/api/v1/auth/verify-email').send({ email, otp: lastOtp });
  const login = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password: 'StrongUser@2026' });
  return {
    token: login.body.data.accessToken as string,
    userId: login.body.data.user.id as string,
    email,
  };
}

describe('Dashboard Group Expense Shares & UPI Settlement Safety', () => {
  beforeAll(async () => {
    mongod = await MongoMemoryServer.create();
    await connectDatabase(mongod.getUri());
    vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (p) => {
      lastOtp = p.otp;
      return { sent: true };
    });
    vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
    vi.spyOn(emailService, 'sendGroupInvitationEmail').mockResolvedValue({ sent: true });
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
      GroupModel.deleteMany({}),
      GroupMemberModel.deleteMany({}),
      GroupInvitationModel.deleteMany({}),
      GroupExpenseModel.deleteMany({}),
      GroupSettlementModel.deleteMany({}),
    ]);
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await disconnectDatabase();
    if (mongod) await mongod.stop();
  });

  it('shows only the user own share on Dashboard, excludes non-participants and deleted expenses', async () => {
    const alice = await createUser('Alice', 'alice-dash@hisabsetu.app');
    const bob = await createUser('Bob', 'bob-dash@hisabsetu.app');
    const carol = await createUser('Carol', 'carol-dash@hisabsetu.app');

    const gRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Goa Trip', category: 'trip', currency: 'INR' });
    const groupId = gRes.body.data.group.id as string;

    for (const m of [bob, carol]) {
      const inv = await request(app)
        .post(`/api/v1/groups/${groupId}/invitations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: m.email });
      await request(app)
        .post(`/api/v1/invitations/id/${inv.body.data.invitation.id}/accept`)
        .set('Authorization', `Bearer ${m.token}`);
    }

    // Group dinner: ₹8,000 total. Alice share ₹7,800, Bob share ₹200. Carol did NOT participate.
    const today = new Date().toISOString().slice(0, 10);
    await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Group Dinner',
        totalAmountMinor: 800000,
        paidByUserId: alice.userId,
        category: 'Food & Dining',
        expenseDate: today,
        splitMethod: 'exact',
        participants: [
          { userId: alice.userId, exactMinor: 780000 },
          { userId: bob.userId, exactMinor: 20000 },
        ],
      });

    // Deleted group expense must NOT appear on Dashboard
    const delExp = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Deleted Dinner',
        totalAmountMinor: 50000,
        paidByUserId: alice.userId,
        category: 'Food & Dining',
        expenseDate: today,
        splitMethod: 'equal',
        participants: [{ userId: bob.userId }],
      });
    await request(app)
      .delete(`/api/v1/groups/${groupId}/expenses/${delExp.body.data.expense.id}`)
      .set('Authorization', `Bearer ${alice.token}`);

    // Bob sees ONLY ₹200 (20000) share, NOT ₹8,000
    const bobRecent = await request(app)
      .get('/api/v1/dashboard/recent-transactions?limit=10')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobRecent.status).toBe(200);
    expect(bobRecent.body.data.items).toHaveLength(1);
    expect(bobRecent.body.data.items[0].type).toBe('group_expense_share');
    expect(bobRecent.body.data.items[0].amountMinor).toBe(20000);
    expect(bobRecent.body.data.items[0].totalGroupAmountMinor).toBe(800000);
    expect(bobRecent.body.data.items[0].groupName).toBe('Goa Trip');

    const bobOverview = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobOverview.body.data.monthGroupSharesByCurrency).toEqual([
      { currency: 'INR', amountMinor: 20000 },
    ]);
    expect(bobOverview.body.data.totalTransactionsCount).toBe(0); // personal wallet txns unchanged

    // Carol (non-participant) sees zero group shares
    const carolRecent = await request(app)
      .get('/api/v1/dashboard/recent-transactions?limit=10')
      .set('Authorization', `Bearer ${carol.token}`);
    expect(carolRecent.body.data.items).toHaveLength(0);
  });

  it('handles UPI ID privacy, wallet-funded & no-wallet settlements, failed/cancelled attempts, and idempotent confirmation', async () => {
    const alice = await createUser('Alice', 'alice-upi@hisabsetu.app');
    const bob = await createUser('Bob', 'bob-upi@hisabsetu.app');
    const carol = await createUser('Carol', 'carol-upi@hisabsetu.app');

    // Invalid UPI ID rejected
    const badUpi = await request(app)
      .patch('/api/v1/settings/profile')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ upiId: 'not-a-valid-upi' });
    expect(badUpi.status).toBe(400);

    // Valid UPI ID saved
    const okUpi = await request(app)
      .patch('/api/v1/settings/profile')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ upiId: 'alice@upi', upiDisplayName: 'Alice Sharma' });
    expect(okUpi.status).toBe(200);
    expect(okUpi.body.data.user.upiId).toBe('alice@upi');

    // Group setup
    const gRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'UPI Group', category: 'friends', currency: 'INR' });
    const groupId = gRes.body.data.group.id as string;

    for (const m of [bob, carol]) {
      const inv = await request(app)
        .post(`/api/v1/groups/${groupId}/invitations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: m.email });
      await request(app)
        .post(`/api/v1/invitations/id/${inv.body.data.invitation.id}/accept`)
        .set('Authorization', `Bearer ${m.token}`);
    }

    // Expense: Alice paid ₹400 for Alice & Bob (Bob owes Alice ₹200; Carol owes nothing)
    await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Coffee',
        totalAmountMinor: 40000,
        paidByUserId: alice.userId,
        category: 'Food & Dining',
        expenseDate: new Date().toISOString().slice(0, 10),
        splitMethod: 'equal',
        participants: [{ userId: alice.userId }, { userId: bob.userId }],
      });

    // Privacy check: Bob sees Alice's UPI ID; Carol (unrelated) does NOT!
    const bobSugg = await request(app)
      .get(`/api/v1/groups/${groupId}/settlement-suggestions`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(bobSugg.body.data.suggestions[0].toUserUpiId).toBe('alice@upi');

    const carolSugg = await request(app)
      .get(`/api/v1/groups/${groupId}/settlement-suggestions`)
      .set('Authorization', `Bearer ${carol.token}`);
    expect(carolSugg.body.data.suggestions[0].toUserUpiId).toBeUndefined();

    // Create wallets for Bob: one with ₹50 (insufficient), one with ₹500 (sufficient)
    const smallWallet = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ name: 'Small', type: 'cash', openingBalanceMinor: 5000, currency: 'INR' });
    const bigWallet = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ name: 'Main Bank', type: 'bank', openingBalanceMinor: 50000, currency: 'INR' });

    // Insufficient wallet balance rejected
    const insuff = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/upi/initiate`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({
        toUserId: alice.userId,
        amountMinor: 20000,
        walletId: smallWallet.body.data.wallet.id,
      });
    expect(insuff.status).toBe(400);

    // Initiate cancelled attempt with bigWallet -> must NOT deduct!
    const initCancel = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/upi/initiate`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({
        toUserId: alice.userId,
        amountMinor: 20000,
        walletId: bigWallet.body.data.wallet.id,
      });
    expect(initCancel.status).toBe(201);
    expect(initCancel.body.data.upiUri).toContain('upi://pay?');
    expect(initCancel.body.data.settlement.status).toBe('pending');
    expect(initCancel.body.data.settlement.paymentStatus).toBe('initiated');

    // Verify wallet NOT deducted yet during initiation
    const wMid = await request(app)
      .get(`/api/v1/wallets/${bigWallet.body.data.wallet.id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(wMid.body.data.wallet.currentBalanceMinor).toBe(50000);

    // Cancel attempt -> wallet still ₹500
    const cancelRes = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/${initCancel.body.data.settlement.id}/upi/confirm`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ outcome: 'cancelled' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.settlement.paymentStatus).toBe('cancelled');

    const wAfterCancel = await request(app)
      .get(`/api/v1/wallets/${bigWallet.body.data.wallet.id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(wAfterCancel.body.data.wallet.currentBalanceMinor).toBe(50000);

    // Initiate & confirm wallet-funded ₹100 partial settlement
    const initPaid = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/upi/initiate`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({
        toUserId: alice.userId,
        amountMinor: 10000,
        walletId: bigWallet.body.data.wallet.id,
      });
    expect(initPaid.status).toBe(201);

    const paid1 = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/${initPaid.body.data.settlement.id}/upi/confirm`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ outcome: 'paid' });
    expect(paid1.status).toBe(200);
    expect(paid1.body.data.settlement.status).toBe('completed');
    expect(paid1.body.data.settlement.isUserConfirmed).toBe(true);

    // Duplicate confirmation MUST be idempotent (never double-deduct!)
    const paid2 = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/${initPaid.body.data.settlement.id}/upi/confirm`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ outcome: 'paid' });
    expect(paid2.status).toBe(200);

    const wAfterPaid = await request(app)
      .get(`/api/v1/wallets/${bigWallet.body.data.wallet.id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(wAfterPaid.body.data.wallet.currentBalanceMinor).toBe(40000); // deducted ₹100 ONCE

    // Remaining ₹100 via NO-wallet UPI settlement -> wallet stays ₹400!
    const initNoWallet = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/upi/initiate`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({
        toUserId: alice.userId,
        amountMinor: 10000,
        walletId: null,
      });
    expect(initNoWallet.status).toBe(201);

    await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/${initNoWallet.body.data.settlement.id}/upi/confirm`)
      .set('Authorization', `Bearer ${bob.token}`)
      .send({ outcome: 'paid' });

    const wAfterNoWallet = await request(app)
      .get(`/api/v1/wallets/${bigWallet.body.data.wallet.id}`)
      .set('Authorization', `Bearer ${bob.token}`);
    expect(wAfterNoWallet.body.data.wallet.currentBalanceMinor).toBe(40000); // untouched!

    // Bob's group balance is now 0
    const finalSummary = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${bob.token}`);
    const bobBal = finalSummary.body.data.balances.find(
      (b: { userId: string }) => b.userId === bob.userId
    );
    expect(bobBal.netBalanceMinor).toBe(0);
  });
});
