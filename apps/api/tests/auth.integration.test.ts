import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  EmailOtpModel,
  PasswordResetTokenModel,
  SecurityEventModel,
  SessionModel,
  UserModel,
  UserProfileModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { generateNumericOtp, generateRandomToken, hmacOtp, sha256 } from '../src/utils/crypto.js';

let mongod: MongoMemoryServer;
const app = createApp();

let lastOtp = '';
let lastResetUrl = '';

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true, providerMessageId: 'mock-otp-id' };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({
    sent: true,
    providerMessageId: 'mock-welcome-id',
  });
  vi.spyOn(emailService, 'sendPasswordResetEmail').mockImplementation(async (params) => {
    lastResetUrl = params.resetUrl;
    return { sent: true, providerMessageId: 'mock-reset-id' };
  });
  vi.spyOn(emailService, 'sendPasswordChangedNotification').mockResolvedValue({
    sent: true,
    providerMessageId: 'mock-pwd-changed-id',
  });
});

beforeEach(async () => {
  lastOtp = '';
  lastResetUrl = '';
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    PasswordResetTokenModel.deleteMany({}),
    SecurityEventModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  vi.restoreAllMocks();
  await disconnectDatabase();
  if (mongod) {
    await mongod.stop();
  }
});

async function registerAndVerifyUser(email = 'aarav@example.com', password = 'StrongUser@2026') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    fullName: 'Aarav Patel',
    email,
    password,
    confirmPassword: password,
  });
  expect(reg.status).toBe(201);
  const otp = lastOtp;
  expect(otp).toMatch(/^\d{6}$/);

  const verify = await request(app).post('/api/v1/auth/verify-email').send({ email, otp });
  expect(verify.status).toBe(200);
  return { email, password };
}

describe('Auth integration tests', () => {
  it('1-4. handles registration, duplicate email, invalid email, and weak password', async () => {
    const badEmail = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav',
      email: 'not-an-email',
      password: 'StrongUser@2026',
    });
    expect(badEmail.status).toBe(400);

    const weakPwd = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav',
      email: 'aarav@example.com',
      password: '123',
    });
    expect(weakPwd.status).toBe(400);

    const ok = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'Aarav@Example.com',
      password: 'StrongUser@2026',
      confirmPassword: 'StrongUser@2026',
    });
    expect(ok.status).toBe(201);
    expect(ok.body.data.user.isEmailVerified).toBe(false);
    expect(ok.body.data.user.passwordHash).toBeUndefined();

    const dup = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'aarav@example.com',
      password: 'StrongUser@2026',
      confirmPassword: 'StrongUser@2026',
    });
    expect(dup.status).toBe(409);
  });

  it('5-8. handles OTP verification, incorrect OTP, expired OTP, and OTP reuse prevention', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'otp@example.com',
      password: 'StrongUser@2026',
    });
    const validOtp = lastOtp;

    const wrong = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'otp@example.com', otp: '000000' === validOtp ? '111111' : '000000' });
    expect(wrong.status).toBe(400);

    const verified = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'otp@example.com', otp: validOtp });
    expect(verified.status).toBe(200);

    // Reuse attempt (already verified)
    const reuse = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'otp@example.com', otp: validOtp });
    expect(reuse.status).toBe(200);

    // Expired OTP test on another user
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Diya Shah',
      email: 'expired@example.com',
      password: 'StrongUser@2026',
    });
    const expiredOtp = generateNumericOtp(6);
    await EmailOtpModel.updateMany(
      { email: 'expired@example.com' },
      { $set: { otpHash: hmacOtp(expiredOtp, 'expired@example.com'), expiresAt: new Date(Date.now() - 10_000) } }
    );
    const expRes = await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'expired@example.com', otp: expiredOtp });
    expect(expRes.status).toBe(400);
  });

  it('9-11. enforces unverified email login policy, wrong password, and successful login', async () => {
    await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'login@example.com',
      password: 'StrongUser@2026',
    });

    const unverifiedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'StrongUser@2026' });
    expect(unverifiedLogin.status).toBe(403);
    expect(unverifiedLogin.body.error.code).toBe('EMAIL_NOT_VERIFIED');

    await request(app)
      .post('/api/v1/auth/verify-email')
      .send({ email: 'login@example.com', otp: lastOtp });

    const wrongPwd = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'login@example.com', password: 'WrongPassword@1' });
    expect(wrongPwd.status).toBe(401);

    const okLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-client-type', 'mobile')
      .send({ email: 'login@example.com', password: 'StrongUser@2026' });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.data.accessToken).toBeTruthy();
    expect(okLogin.body.data.refreshToken).toBeTruthy();
    expect(okLogin.headers['set-cookie']).toBeDefined();
  });

  it('12-13. rotates refresh tokens and detects refresh token reuse', async () => {
    const { email, password } = await registerAndVerifyUser('rotate@example.com');
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('x-client-type', 'mobile')
      .send({ email, password });

    const firstRefresh = loginRes.body.data.refreshToken as string;

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(refreshRes.status).toBe(200);
    const secondRefresh = refreshRes.body.data.refreshToken as string;
    expect(secondRefresh).toBeTruthy();
    expect(secondRefresh).not.toBe(firstRefresh);

    // Reusing firstRefresh after rotation must fail (401)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: firstRefresh });
    expect(reuseRes.status).toBe(401);
  });

  it('14-15. supports logout and logout-all session revocation', async () => {
    const { email, password } = await registerAndVerifyUser('logout@example.com');

    const s1 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-client-type', 'mobile')
      .send({ email, password });
    const s2 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-client-type', 'mobile')
      .send({ email, password });

    const meBefore = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s1.body.data.accessToken}`);
    expect(meBefore.status).toBe(200);

    const logoutOne = await request(app)
      .post('/api/v1/auth/logout')
      .send({ refreshToken: s1.body.data.refreshToken });
    expect(logoutOne.status).toBe(200);

    // Access token tied to revoked session is now rejected
    const meAfterLogout = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s1.body.data.accessToken}`);
    expect(meAfterLogout.status).toBe(401);

    // Session 2 still works until logout-all
    const logoutAll = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${s2.body.data.accessToken}`);
    expect(logoutAll.status).toBe(200);

    const meAfterAll = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${s2.body.data.accessToken}`);
    expect(meAfterAll.status).toBe(401);
  });

  it('16-18. handles forgot password, reset password, and expired reset token', async () => {
    const { email } = await registerAndVerifyUser('reset@example.com');

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ email });
    expect(forgotRes.status).toBe(200);
    expect(lastResetUrl).toContain('token=');
    const token = new URL(lastResetUrl).searchParams.get('token')!;

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'NewStrongUser@2026',
      confirmPassword: 'NewStrongUser@2026',
    });
    expect(resetRes.status).toBe(200);

    // Old token cannot be reused
    const reuseReset = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'AnotherStrong@2026',
    });
    expect(reuseReset.status).toBe(400);

    // Login works with new password
    const loginNew = await request(app)
      .post('/api/v1/auth/login')
      .send({ email, password: 'NewStrongUser@2026' });
    expect(loginNew.status).toBe(200);

    // Expired reset token
    const expiredRaw = generateRandomToken(32);
    const userDoc = await UserModel.findOne({ normalizedEmail: email });
    await PasswordResetTokenModel.create({
      userId: userDoc!._id,
      tokenHash: sha256(expiredRaw),
      expiresAt: new Date(Date.now() - 10_000),
    });
    const expRes = await request(app).post('/api/v1/auth/reset-password').send({
      token: expiredRaw,
      password: 'AnotherStrong@2026',
    });
    expect(expRes.status).toBe(400);
  });

  it('19-20. rejects unauthorized routes and enforces session ownership isolation', async () => {
    const unauth = await request(app).get('/api/v1/auth/me');
    expect(unauth.status).toBe(401);

    const u1 = await registerAndVerifyUser('user1@example.com');
    const u2 = await registerAndVerifyUser('user2@example.com');

    const l1 = await request(app).post('/api/v1/auth/login').send(u1);
    const l2 = await request(app).post('/api/v1/auth/login').send(u2);

    const u2Sessions = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${l2.body.data.accessToken}`);
    expect(u2Sessions.status).toBe(200);
    const u2SessionId = u2Sessions.body.data.sessions[0].id as string;

    // User 1 cannot revoke User 2's session
    const crossRevoke = await request(app)
      .delete(`/api/v1/auth/sessions/${u2SessionId}`)
      .set('Authorization', `Bearer ${l1.body.data.accessToken}`);
    expect(crossRevoke.status).toBe(404);

    // User 2 can revoke their own session
    const ownRevoke = await request(app)
      .delete(`/api/v1/auth/sessions/${u2SessionId}`)
      .set('Authorization', `Bearer ${l2.body.data.accessToken}`);
    expect(ownRevoke.status).toBe(200);
  });
});
