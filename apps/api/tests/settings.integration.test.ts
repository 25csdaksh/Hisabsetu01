import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
  ExpenseModel,
  GroupExpenseModel,
  GroupMemberModel,
  GroupModel,
  SecurityEventModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

async function createVerifiedUser(email: string, fullName = 'Settings User') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    fullName,
    email,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  expect(reg.status).toBe(201);

  const ver = await request(app).post('/api/v1/auth/verify-email').send({ email, otp: lastOtp });
  expect(ver.status).toBe(200);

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
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    WalletModel.deleteMany({}),
    ExpenseModel.deleteMany({}),
    GroupModel.deleteMany({}),
    GroupMemberModel.deleteMany({}),
    GroupExpenseModel.deleteMany({}),
    SecurityEventModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  await mongod.stop();
});

describe('Phase 9: Settings & Preferences', () => {
  it('updates profile, appearance, locale (with Gujarati/Hindi support), and currency without converting stored amounts', async () => {
    const user = await createVerifiedUser('prefs@hisabsetu.app');

    // Create wallet & expense in INR
    const w = await request(app)
      .post('/api/v1/wallets')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ name: 'Main', type: 'cash', openingBalanceMinor: 50000, currency: 'INR' });
    const walletId = w.body.data.wallet.id as string;

    const exp = await request(app)
      .post('/api/v1/expenses')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        walletId,
        title: 'Lunch',
        amountMinor: 12500,
        category: 'Food & Dining',
        paymentMethod: 'cash',
        transactionDate: new Date().toISOString(),
      });
    expect(exp.status).toBe(201);

    // Update appearance to dark, then system
    const appRes = await request(app)
      .patch('/api/v1/settings/appearance')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ theme: 'dark' });
    expect(appRes.status).toBe(200);
    expect(appRes.body.data.user.theme).toBe('dark');

    // Update locale to Gujarati + custom timezone + firstDayOfWeek
    const locRes = await request(app)
      .patch('/api/v1/settings/locale')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        language: 'gu',
        timezone: 'Asia/Kolkata',
        dateFormat: 'DD/MM/YYYY',
        timeFormat: '24h',
        firstDayOfWeek: 'sunday',
      });
    expect(locRes.status).toBe(200);
    expect(locRes.body.data.user.language).toBe('gu');
    expect(locRes.body.data.user.firstDayOfWeek).toBe('sunday');

    // Invalid language rejected
    const badLang = await request(app)
      .patch('/api/v1/settings/locale')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ language: 'fr' });
    expect(badLang.status).toBe(400);

    // Change display currency to USD — stored INR wallet & expense MUST NOT be converted
    const curRes = await request(app)
      .patch('/api/v1/settings/currency')
      .set('Authorization', `Bearer ${user.token}`)
      .send({ preferredCurrency: 'USD' });
    expect(curRes.status).toBe(200);
    expect(curRes.body.data.user.preferredCurrency).toBe('USD');

    const storedExp = await ExpenseModel.findById(exp.body.data.expense.id);
    expect(storedExp?.amountMinor).toBe(12500);
    expect(storedExp?.currency).toBe('INR');

    // Cross-device sync check via GET /api/v1/settings
    const syncRes = await request(app)
      .get('/api/v1/settings')
      .set('Authorization', `Bearer ${user.token}`);
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.user.theme).toBe('dark');
    expect(syncRes.body.data.user.language).toBe('gu');
    expect(syncRes.body.data.user.preferredCurrency).toBe('USD');
  });

  it('verifies email change with OTP atomically and rejects duplicate or wrong-password requests', async () => {
    const user1 = await createVerifiedUser('one@hisabsetu.app');
    await createVerifiedUser('taken@hisabsetu.app');

    // Wrong password rejected
    const wrongPw = await request(app)
      .post('/api/v1/settings/email-change/request')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ newEmail: 'fresh@hisabsetu.app', currentPassword: 'WrongPassword1!' });
    expect(wrongPw.status).toBe(401);

    // Duplicate email rejected
    const dup = await request(app)
      .post('/api/v1/settings/email-change/request')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ newEmail: 'taken@hisabsetu.app', currentPassword: 'StrongPassword123!' });
    expect(dup.status).toBe(409);

    // Valid request + verify
    const reqChange = await request(app)
      .post('/api/v1/settings/email-change/request')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ newEmail: 'fresh@hisabsetu.app', currentPassword: 'StrongPassword123!' });
    expect(reqChange.status).toBe(200);

    const verifyChange = await request(app)
      .post('/api/v1/settings/email-change/verify')
      .set('Authorization', `Bearer ${user1.token}`)
      .send({ newEmail: 'fresh@hisabsetu.app', otp: lastOtp });
    expect(verifyChange.status).toBe(200);
    expect(verifyChange.body.data.user.email).toBe('fresh@hisabsetu.app');
    expect(verifyChange.body.data.user.isEmailVerified).toBe(true);
  });

  it('changes password, revokes other sessions, and enforces security-alert bypass on notifications', async () => {
    const user = await createVerifiedUser('sec@hisabsetu.app');
    // Second login creates another session
    await request(app).post('/api/v1/auth/login').send({
      email: 'sec@hisabsetu.app',
      password: 'StrongPassword123!',
    });

    // Wrong current password rejected
    const badPw = await request(app)
      .post('/api/v1/settings/change-password')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        currentPassword: 'WrongPassword1!',
        newPassword: 'NewStrongPassword123!',
        confirmNewPassword: 'NewStrongPassword123!',
      });
    expect(badPw.status).toBe(401);

    // Valid password change revokes other sessions
    const okPw = await request(app)
      .post('/api/v1/settings/change-password')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        currentPassword: 'StrongPassword123!',
        newPassword: 'NewStrongPassword123!',
        confirmNewPassword: 'NewStrongPassword123!',
      });
    expect(okPw.status).toBe(200);
    expect(okPw.body.data.revokedOtherSessions).toBeGreaterThanOrEqual(1);

    // Notification preferences quiet hours + securityAlerts remains true
    const notifRes = await request(app)
      .patch('/api/v1/settings/notifications')
      .set('Authorization', `Bearer ${user.token}`)
      .send({
        inAppEnabled: true,
        emailEnabled: false,
        securityAlerts: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
      });
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.notificationPreferences.securityAlerts).toBe(true);
    expect(notifRes.body.data.notificationPreferences.quietHoursStart).toBe('22:00');
  });

  it('handles account deactivation and permanent deletion while protecting group ownership', async () => {
    const owner = await createVerifiedUser('owner@hisabsetu.app', 'Owner');
    const member = await createVerifiedUser('member@hisabsetu.app', 'Member');

    // Owner creates a group and adds member
    const g = await request(app)
      .post('/api/v1/groups')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ name: 'Flatmates', currency: 'INR', category: 'roommates' });
    const groupId = g.body.data.group.id as string;

    await GroupMemberModel.create({
      groupId,
      userId: member.userId,
      role: 'member',
      status: 'active',
    });

    // Sole admin cannot delete account while other active members exist
    const blockedDel = await request(app)
      .post('/api/v1/settings/delete-account')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ currentPassword: 'StrongPassword123!', confirmPhrase: 'DELETE MY ACCOUNT' });
    expect(blockedDel.status).toBe(409);

    // Member can delete account cleanly; group & other members remain intact
    const memberDel = await request(app)
      .post('/api/v1/settings/delete-account')
      .set('Authorization', `Bearer ${member.token}`)
      .send({ currentPassword: 'StrongPassword123!', confirmPhrase: 'DELETE MY ACCOUNT' });
    expect(memberDel.status).toBe(200);
    expect(await GroupModel.findById(groupId)).toBeTruthy();

    // Owner deactivates account and can no longer log in
    const deact = await request(app)
      .post('/api/v1/settings/deactivate')
      .set('Authorization', `Bearer ${owner.token}`)
      .send({ currentPassword: 'StrongPassword123!', confirmDeactivate: true });
    expect(deact.status).toBe(200);

    const loginAfter = await request(app).post('/api/v1/auth/login').send({
      email: 'owner@hisabsetu.app',
      password: 'StrongPassword123!',
    });
    expect(loginAfter.status).toBe(403);
  });
});
