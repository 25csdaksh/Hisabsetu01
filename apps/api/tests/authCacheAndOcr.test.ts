import { MongoMemoryServer } from 'mongodb-memory-server';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mockRecognize = vi.fn();
const mockTerminate = vi.fn();
const mockCreateWorker = vi.fn();

vi.mock('tesseract.js', () => ({
  PSM: { AUTO: '3' },
  createWorker: (...args: unknown[]) => mockCreateWorker(...args),
}));

import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import {
  getAuthCacheSizeForTests,
  setAuthCacheEnabledForTests,
} from '../src/middleware/auth.js';
import {
  EmailOtpModel,
  PasswordResetTokenModel,
  SessionModel,
  UserModel,
  UserProfileModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { ocrService, terminateOcrWorkers } from '../src/services/ocr.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';
let lastResetUrl = '';

async function createVerifiedUserAndLogin(email: string, password = 'StrongUser@2026') {
  const reg = await request(app).post('/api/v1/auth/register').send({
    fullName: 'Cache Audit User',
    email,
    password,
    confirmPassword: password,
  });
  expect(reg.status).toBe(201);

  const verify = await request(app).post('/api/v1/auth/verify-email').send({
    email,
    otp: lastOtp,
  });
  expect(verify.status).toBe(200);

  const loginRes = await request(app).post('/api/v1/auth/login').send({
    email,
    password,
    rememberDevice: true,
  });
  expect(loginRes.status).toBe(200);

  return {
    accessToken: loginRes.body.data.accessToken as string,
    userId: loginRes.body.data.user.id as string,
  };
}

describe('Auth Cache Security & OCR Worker Concurrency Audit', () => {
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

    setAuthCacheEnabledForTests(true);
  });

  beforeEach(async () => {
    setAuthCacheEnabledForTests(false);
    setAuthCacheEnabledForTests(true);
    await Promise.all([
      UserModel.deleteMany({}),
      UserProfileModel.deleteMany({}),
      SessionModel.deleteMany({}),
      EmailOtpModel.deleteMany({}),
      PasswordResetTokenModel.deleteMany({}),
    ]);
    mockCreateWorker.mockReset();
    mockRecognize.mockReset();
    mockTerminate.mockReset();
    await terminateOcrWorkers();
  });

  afterAll(async () => {
    setAuthCacheEnabledForTests(false);
    await terminateOcrWorkers();
    await disconnectDatabase();
    if (mongod) {
      await mongod.stop();
    }
  });

  it('populates auth cache and immediately rejects revoked session without waiting for TTL', async () => {
    const { accessToken } = await createVerifiedUserAndLogin('revoke-audit@example.com');

    // Populate auth cache
    const me1 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me1.status).toBe(200);
    expect(getAuthCacheSizeForTests()).toBe(1);

    // Fetch current session ID and revoke it
    const sessionsRes = await request(app)
      .get('/api/v1/auth/sessions')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(sessionsRes.status).toBe(200);
    const sessionId = sessionsRes.body.data.sessions[0].id as string;

    const revokeRes = await request(app)
      .delete(`/api/v1/auth/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(revokeRes.status).toBe(200);

    // Immediately verify cached token is rejected
    const me2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me2.status).toBe(401);
  });

  it('immediately rejects cached token after logout-all', async () => {
    const { accessToken } = await createVerifiedUserAndLogin('logoutall-audit@example.com');

    const me1 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me1.status).toBe(200);
    expect(getAuthCacheSizeForTests()).toBe(1);

    const logoutAllRes = await request(app)
      .post('/api/v1/auth/logout-all')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(logoutAllRes.status).toBe(200);

    const me2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me2.status).toBe(401);
  });

  it('immediately rejects other cached sessions after password change', async () => {
    const email = 'pwdchange-audit@example.com';
    const session1 = await createVerifiedUserAndLogin(email);
    const login2 = await request(app).post('/api/v1/auth/login').send({
      email,
      password: 'StrongUser@2026',
      rememberDevice: true,
    });
    expect(login2.status).toBe(200);
    const token2 = login2.body.data.accessToken as string;

    // Populate auth cache for session2
    const me2Before = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token2}`);
    expect(me2Before.status).toBe(200);
    expect(getAuthCacheSizeForTests()).toBeGreaterThanOrEqual(1);

    // Change password from session1
    const changeRes = await request(app)
      .post('/api/v1/settings/change-password')
      .set('Authorization', `Bearer ${session1.accessToken}`)
      .send({
        currentPassword: 'StrongUser@2026',
        newPassword: 'NewPassword@456',
      });
    expect(changeRes.status).toBe(200);

    // Session2 must be rejected immediately
    const me2After = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${token2}`);
    expect(me2After.status).toBe(401);
  });

  it('immediately rejects cached token after password reset', async () => {
    const email = 'pwdreset-audit@example.com';
    const { accessToken } = await createVerifiedUserAndLogin(email);

    const me1 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me1.status).toBe(200);
    expect(getAuthCacheSizeForTests()).toBe(1);

    await request(app).post('/api/v1/auth/forgot-password').send({ email });
    const token = new URL(lastResetUrl).searchParams.get('token');
    expect(token).toBeTruthy();

    const resetRes = await request(app).post('/api/v1/auth/reset-password').send({
      token,
      password: 'ResetPassword@789',
    });
    expect(resetRes.status).toBe(200);

    const me2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(me2.status).toBe(401);
  });

  it('immediately rejects cached token after account deactivation and deletion', async () => {
    const emailDeact = 'deact-audit@example.com';
    const sDeact = await createVerifiedUserAndLogin(emailDeact);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${sDeact.accessToken}`);
    expect(getAuthCacheSizeForTests()).toBe(1);

    const deactRes = await request(app)
      .post('/api/v1/settings/deactivate')
      .set('Authorization', `Bearer ${sDeact.accessToken}`)
      .send({ currentPassword: 'StrongUser@2026', confirmDeactivate: true });
    expect(deactRes.status).toBe(200);

    const meAfterDeact = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sDeact.accessToken}`);
    expect(meAfterDeact.status).toBe(401);

    const emailDel = 'delete-audit@example.com';
    const sDel = await createVerifiedUserAndLogin(emailDel);
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${sDel.accessToken}`);

    const delRes = await request(app)
      .post('/api/v1/settings/delete-account')
      .set('Authorization', `Bearer ${sDel.accessToken}`)
      .send({ currentPassword: 'StrongUser@2026', confirmPhrase: 'DELETE MY ACCOUNT' });
    expect(delRes.status).toBe(200);

    const meAfterDel = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${sDel.accessToken}`);
    expect(meAfterDel.status).toBe(401);
  });

  it('reuses OCR worker per language, serializes concurrent scans, and recovers from worker failure', async () => {
    let activeRecognitions = 0;
    let maxConcurrent = 0;

    const makePng = (width: number) =>
      sharp({
        create: {
          width,
          height: 40,
          channels: 3,
          background: { r: 255, g: 255, b: 255 },
        },
      })
        .png()
        .toBuffer();

    const [bufR1, bufR2, bufR3, bufCrash, bufRecovered] = await Promise.all([
      makePng(1200),
      makePng(1201),
      makePng(1202),
      makePng(1203),
      makePng(1204),
    ]);

    const labelByProcessedWidth: Record<number, string> = {
      1200: 'R1',
      1201: 'R2',
      1202: 'R3',
      1203: 'CRASH',
      1204: 'RECOVERED',
    };

    mockCreateWorker.mockImplementation(async () => ({
      setParameters: vi.fn().mockResolvedValue(undefined),
      recognize: async (buf: Buffer) => {
        activeRecognitions += 1;
        maxConcurrent = Math.max(maxConcurrent, activeRecognitions);
        await new Promise((r) => setTimeout(r, 15));
        activeRecognitions -= 1;
        const meta = await sharp(buf).metadata();
        const label = labelByProcessedWidth[meta.width ?? 0] ?? 'UNKNOWN';
        if (label === 'CRASH') {
          throw new Error('WASM worker crashed');
        }
        return { data: { text: `OCR:${label}`, confidence: 88 } };
      },
      terminate: mockTerminate.mockResolvedValue(undefined),
    }));

    const [r1, r2, r3] = await Promise.all([
      ocrService.extractText(bufR1, 'eng'),
      ocrService.extractText(bufR2, 'eng'),
      ocrService.extractText(bufR3, 'guj'),
    ]);

    expect(r1.text).toBe('OCR:R1');
    expect(r2.text).toBe('OCR:R2');
    expect(r3.text).toBe('OCR:R3');
    // Only 1 worker per language created (2 total: eng + guj)
    expect(mockCreateWorker).toHaveBeenCalledTimes(2);
    // eng scans were serialized (never >1 concurrent per language; maxConcurrent <= 2 across eng+guj)
    expect(maxConcurrent).toBeLessThanOrEqual(2);

    // Worker failure evicts broken worker and recovers on next call
    await expect(ocrService.extractText(bufCrash, 'eng')).rejects.toThrow(
      'WASM worker crashed'
    );
    expect(mockTerminate).toHaveBeenCalledTimes(1);

    const recovered = await ocrService.extractText(bufRecovered, 'eng');
    expect(recovered.text).toBe('OCR:RECOVERED');
    expect(mockCreateWorker).toHaveBeenCalledTimes(3);

    await terminateOcrWorkers();
    expect(mockTerminate).toHaveBeenCalledTimes(3);
  });
});
