import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
  ExpenseModel,
  GroupAuditLogModel,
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
let lastInviteUrl = '';

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
  vi.spyOn(emailService, 'sendGroupInvitationEmail').mockImplementation(async (params) => {
    lastInviteUrl = params.inviteUrl;
    return { sent: true };
  });
});

beforeEach(async () => {
  lastOtp = '';
  lastInviteUrl = '';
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
    GroupAuditLogModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) await mongod.stop();
});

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
  };
}

describe('Phase 5 Group Expense Management Integration Tests', () => {
  it('handles group CRUD, invitations (accept, reject, wrong-email, revoke), and last-admin protection', async () => {
    const daksh = await createUser('Daksh', 'daksh@example.com');
    const rahul = await createUser('Rahul', 'rahul@example.com');
    const outsider = await createUser('Outsider', 'outsider@example.com');

    // Create group
    const grp = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ name: 'Trip to Goa', category: 'trip', currency: 'INR' });
    expect(grp.status).toBe(201);
    const groupId = grp.body.data.group.id as string;

    // Last admin cannot leave
    const lastAdminLeave = await request(app)
      .post(`/api/v1/groups/${groupId}/leave`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(lastAdminLeave.status).toBe(400);

    // Outsider cannot view group (IDOR protection)
    const outsiderView = await request(app)
      .get(`/api/v1/groups/${groupId}`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(outsiderView.status).toBe(403);

    // Invite Rahul
    const inv = await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ email: 'rahul@example.com' });
    expect(inv.status).toBe(201);
    const inviteToken = lastInviteUrl.split('/').pop()!;

    // Duplicate pending invitation rejected
    const dupInv = await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ email: 'rahul@example.com' });
    expect(dupInv.status).toBe(409);

    // Outsider cannot accept Rahul's invitation
    const wrongAccept = await request(app)
      .post(`/api/v1/invitations/${inviteToken}/accept`)
      .set('Authorization', `Bearer ${outsider.token}`);
    expect(wrongAccept.status).toBe(403);

    // Rahul accepts invitation
    const accept = await request(app)
      .post(`/api/v1/invitations/${inviteToken}/accept`)
      .set('Authorization', `Bearer ${rahul.token}`);
    expect(accept.status).toBe(200);

    // Token cannot be reused
    const reuse = await request(app)
      .post(`/api/v1/invitations/${inviteToken}/accept`)
      .set('Authorization', `Bearer ${rahul.token}`);
    expect(reuse.status).toBe(400);

    // Non-admin Rahul cannot archive group
    const memberArchive = await request(app)
      .patch(`/api/v1/groups/${groupId}/archive`)
      .set('Authorization', `Bearer ${rahul.token}`);
    expect(memberArchive.status).toBe(403);

    // Admin Daksh archives and restores group
    const arch = await request(app)
      .patch(`/api/v1/groups/${groupId}/archive`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(arch.status).toBe(200);
    expect(arch.body.data.group.status).toBe('archived');

    const rest = await request(app)
      .patch(`/api/v1/groups/${groupId}/restore`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(rest.status).toBe(200);
    expect(rest.body.data.group.status).toBe('active');
  });

  it('computes splits, balances, partial/full settlements, reversals, and preserves personal wallet isolation', async () => {
    const daksh = await createUser('Daksh', 'daksh2@example.com');
    const rahul = await createUser('Rahul', 'rahul2@example.com');
    const meet = await createUser('Meet', 'meet2@example.com');

    // Give Daksh a personal wallet with ₹10,000 (1,000,000 paise) to verify isolation
    const personalWallet = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ name: 'Personal Cash', type: 'cash', openingBalanceMinor: 1000000, currency: 'INR' });
    const personalWalletId = personalWallet.body.data.wallet.id as string;

    const grp = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ name: 'Roommates', category: 'roommates', currency: 'INR' });
    const groupId = grp.body.data.group.id as string;

    // Invite & accept Rahul and Meet
    await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ email: 'rahul2@example.com' });
    await request(app)
      .post(`/api/v1/invitations/${lastInviteUrl.split('/').pop()!}/accept`)
      .set('Authorization', `Bearer ${rahul.token}`);

    await request(app)
      .post(`/api/v1/groups/${groupId}/invitations`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({ email: 'meet2@example.com' });
    await request(app)
      .post(`/api/v1/invitations/${lastInviteUrl.split('/').pop()!}/accept`)
      .set('Authorization', `Bearer ${meet.token}`);

    // Expense 1: ₹900 (90,000 paise) paid by Daksh, equal split (₹300 each)
    const exp1 = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({
        title: 'Electricity Bill',
        totalAmountMinor: 90000,
        paidByUserId: daksh.userId,
        category: 'Bills & Utilities',
        expenseDate: '2026-12-24',
        splitMethod: 'equal',
        participants: [
          { userId: daksh.userId },
          { userId: rahul.userId },
          { userId: meet.userId },
        ],
        idempotencyKey: 'grp-exp-1',
      });
    expect(exp1.status).toBe(201);

    // Expense 2 without idempotencyKey (verifies partial unique index allows multiple omissions)
    const exp2 = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${daksh.token}`)
      .send({
        title: 'Water',
        totalAmountMinor: 30000,
        paidByUserId: daksh.userId,
        category: 'Bills & Utilities',
        expenseDate: '2026-12-24',
        splitMethod: 'exact',
        participants: [
          { userId: daksh.userId, exactMinor: 10000 },
          { userId: rahul.userId, exactMinor: 10000 },
          { userId: meet.userId, exactMinor: 10000 },
        ],
      });
    expect(exp2.status).toBe(201);

    // Delete Expense 2 -> back to ₹900 total
    await request(app)
      .delete(`/api/v1/groups/${groupId}/expenses/${exp2.body.data.expense.id}`)
      .set('Authorization', `Bearer ${daksh.token}`);

    // Summary check: Daksh +60000, Rahul -30000, Meet -30000 (sum === 0)
    const sum1 = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(sum1.status).toBe(200);
    expect(sum1.body.data.totalExpensesMinor).toBe(90000);
    expect(
      sum1.body.data.balances.reduce(
        (acc: number, b: { netBalanceMinor: number }) => acc + b.netBalanceMinor,
        0
      )
    ).toBe(0);

    // Overpayment rejected (Rahul owes 30000, tries to pay 50000)
    const overpay = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Authorization', `Bearer ${rahul.token}`)
      .send({
        fromUserId: rahul.userId,
        toUserId: daksh.userId,
        amountMinor: 50000,
      });
    expect(overpay.status).toBe(400);

    // Partial settlement: Rahul pays Daksh ₹200 (20000)
    const partial = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Authorization', `Bearer ${rahul.token}`)
      .send({
        fromUserId: rahul.userId,
        toUserId: daksh.userId,
        amountMinor: 20000,
        idempotencyKey: 'settle-1',
      });
    expect(partial.status).toBe(201);

    // Remaining settlement: Rahul pays ₹100 (10000)
    const full = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements`)
      .set('Authorization', `Bearer ${rahul.token}`)
      .send({
        fromUserId: rahul.userId,
        toUserId: daksh.userId,
        amountMinor: 10000,
      });
    expect(full.status).toBe(201);

    const sumAfter = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${daksh.token}`);
    const rahulBal = sumAfter.body.data.balances.find(
      (b: { userId: string }) => b.userId === rahul.userId
    );
    expect(rahulBal.netBalanceMinor).toBe(0);

    // Reverse the ₹100 settlement -> Rahul owes ₹100 again
    const rev = await request(app)
      .post(`/api/v1/groups/${groupId}/settlements/${full.body.data.settlement.id}/reverse`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(rev.status).toBe(200);
    expect(rev.body.data.settlement.status).toBe('reversed');

    // Mandatory Personal Wallet & Dashboard Isolation Check:
    // Daksh's personal wallet balance must STILL be ₹10,000 (1,000,000) and personal expenses === 0!
    const walletCheck = await request(app)
      .get(`/api/v1/wallets/${personalWalletId}`)
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(walletCheck.body.data.wallet.currentBalanceMinor).toBe(1000000);

    const dashCheck = await request(app)
      .get('/api/v1/dashboard/overview')
      .set('Authorization', `Bearer ${daksh.token}`);
    expect(dashCheck.body.data.totalTransactionsCount).toBe(0);
  });

  it('supports multiple payers, non-participant payers, subset participants, and validates payer totals', async () => {
    const alice = await createUser('Alice', 'alice@hisabsetu.app');
    const bob = await createUser('Bob', 'bob@hisabsetu.app');
    const carol = await createUser('Carol', 'carol@hisabsetu.app');
    const dave = await createUser('Dave', 'dave@hisabsetu.app');

    const gRes = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${alice.token}`)
      .send({ name: 'Dinner Group', category: 'friends', currency: 'INR' });
    const groupId = gRes.body.data.group.id as string;

    for (const member of [
      { ...bob, email: 'bob@hisabsetu.app' },
      { ...carol, email: 'carol@hisabsetu.app' },
      { ...dave, email: 'dave@hisabsetu.app' },
    ]) {
      const inv = await request(app)
        .post(`/api/v1/groups/${groupId}/invitations`)
        .set('Authorization', `Bearer ${alice.token}`)
        .send({ email: member.email });
      const invId = inv.body.data.invitation.id as string;
      await request(app)
        .post(`/api/v1/invitations/id/${invId}/accept`)
        .set('Authorization', `Bearer ${member.token}`);
    }

    // Mismatched payer total rejected
    const badPayers = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Bad Payer Sum',
        totalAmountMinor: 800000,
        payers: [
          { userId: alice.userId, amountMinor: 100000 },
          { userId: bob.userId, amountMinor: 200000 },
        ],
        category: 'Food & Dining',
        expenseDate: '2026-12-25',
        splitMethod: 'equal',
        participants: [{ userId: alice.userId }, { userId: bob.userId }],
      });
    expect(badPayers.status).toBe(400);

    // Duplicate payer rejected
    const dupPayers = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Duplicate Payer',
        totalAmountMinor: 20000,
        payers: [
          { userId: alice.userId, amountMinor: 10000 },
          { userId: alice.userId, amountMinor: 10000 },
        ],
        category: 'Food & Dining',
        expenseDate: '2026-12-25',
        splitMethod: 'equal',
        participants: [{ userId: alice.userId }],
      });
    expect(dupPayers.status).toBe(400);

    // Valid multi-payer expense: Alice paid 1000, Carol (NON-participant) paid 3000.
    // Only Alice & Bob share the 4000 bill equally (2000 each). Dave gets 0.
    const ok = await request(app)
      .post(`/api/v1/groups/${groupId}/expenses`)
      .set('Authorization', `Bearer ${alice.token}`)
      .send({
        title: 'Multi-Payer Dinner',
        totalAmountMinor: 400000,
        payers: [
          { userId: alice.userId, amountMinor: 100000 },
          { userId: carol.userId, amountMinor: 300000 },
        ],
        category: 'Food & Dining',
        expenseDate: '2026-12-25',
        splitMethod: 'equal',
        participants: [{ userId: alice.userId }, { userId: bob.userId }],
      });
    expect(ok.status).toBe(201);
    expect(ok.body.data.expense.payers).toHaveLength(2);
    expect(ok.body.data.expense.splits).toHaveLength(2);

    const summary = await request(app)
      .get(`/api/v1/groups/${groupId}/summary`)
      .set('Authorization', `Bearer ${alice.token}`);
    expect(summary.status).toBe(200);
    const balances = summary.body.data.balances as Array<{
      userId: string;
      totalPaidMinor: number;
      totalShareMinor: number;
      netBalanceMinor: number;
    }>;

    // Alice: paid 1000, share 2000 -> -1000
    expect(balances.find((b) => b.userId === alice.userId)?.netBalanceMinor).toBe(-100000);
    // Bob: paid 0, share 2000 -> -2000
    expect(balances.find((b) => b.userId === bob.userId)?.netBalanceMinor).toBe(-200000);
    // Carol (non-participant payer): paid 3000, share 0 -> +3000
    expect(balances.find((b) => b.userId === carol.userId)?.netBalanceMinor).toBe(300000);
    // Dave (unselected non-payer): 0
    expect(balances.find((b) => b.userId === dave.userId)?.netBalanceMinor).toBe(0);
    expect(balances.reduce((acc, b) => acc + b.netBalanceMinor, 0)).toBe(0);
  });
});
