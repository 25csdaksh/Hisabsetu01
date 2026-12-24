import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { EmailOtpModel, SessionModel, UserModel, UserProfileModel } from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';

let mongod: MongoMemoryServer;
let lastOtp = '';

async function registerAndVerify(app: ReturnType<typeof createApp>, email: string) {
  await request(app).post('/api/v1/auth/register').send({
    fullName: 'Persistent User',
    email,
    password: 'StrongPassword123!',
    confirmPassword: 'StrongPassword123!',
  });
  await request(app).post('/api/v1/auth/verify-email').send({ email, otp: lastOtp });
}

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
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  await mongod.stop();
});

describe('Persistent Login & Remember This Device', () => {
  it('sets persistent HttpOnly cookie when rememberDevice is true and restores session across API app restart', async () => {
    const appBeforeRestart = createApp();
    await registerAndVerify(appBeforeRestart, 'persist@hisabsetu.app');

    const loginRes = await request(appBeforeRestart).post('/api/v1/auth/login').send({
      email: 'persist@hisabsetu.app',
      password: 'StrongPassword123!',
      rememberDevice: true,
    });
    expect(loginRes.status).toBe(200);

    const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('hisabsetu_refresh_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Path=/api/v1/auth');
    expect(setCookie).toContain('Max-Age=');

    // Simulate API server restart by creating a brand-new Express app instance
    const appAfterRestart = createApp();
    const refreshRes = await request(appAfterRestart)
      .post('/api/v1/auth/refresh')
      .set('Cookie', setCookie.split(';')[0]);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.data.accessToken).toBeTruthy();

    const rotatedCookie = refreshRes.headers['set-cookie']?.[0] ?? '';
    expect(rotatedCookie).toContain('Max-Age=');

    // Verify /auth/me works with the restored access token
    const meRes = await request(appAfterRestart)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshRes.body.data.accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('persist@hisabsetu.app');

    // Logout clears cookie with matching path
    const logoutRes = await request(appAfterRestart)
      .post('/api/v1/auth/logout')
      .set('Cookie', rotatedCookie.split(';')[0]);
    expect(logoutRes.status).toBe(200);
    const clearedCookie = logoutRes.headers['set-cookie']?.[0] ?? '';
    expect(clearedCookie).toContain('hisabsetu_refresh_token=;');
    expect(clearedCookie).toContain('Path=/api/v1/auth');
  });

  it('omits Max-Age on refresh cookie when rememberDevice is false (browser-session cookie)', async () => {
    const app = createApp();
    await registerAndVerify(app, 'ephemeral@hisabsetu.app');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'ephemeral@hisabsetu.app',
      password: 'StrongPassword123!',
      rememberDevice: false,
    });
    expect(loginRes.status).toBe(200);

    const setCookie = loginRes.headers['set-cookie']?.[0] ?? '';
    expect(setCookie).toContain('hisabsetu_refresh_token=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).not.toContain('Max-Age=');

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', setCookie.split(';')[0]);
    expect(refreshRes.status).toBe(200);
    const rotatedCookie = refreshRes.headers['set-cookie']?.[0] ?? '';
    expect(rotatedCookie).not.toContain('Max-Age=');
  });

  it('prevents HTTP 304 caching on /auth/me and /auth/refresh while preserving public /health ETag', async () => {
    const app = createApp();
    await registerAndVerify(app, 'nocache@hisabsetu.app');

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: 'nocache@hisabsetu.app',
      password: 'StrongPassword123!',
      rememberDevice: true,
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.headers['cache-control']).toContain('no-store');
    expect(loginRes.headers['cache-control']).toContain('private');
    expect(loginRes.headers.etag).toBeUndefined();

    const cookieHeader = (loginRes.headers['set-cookie']?.[0] ?? '').split(';')[0];

    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookieHeader);
    expect(refreshRes.status).toBe(200);
    expect(refreshRes.headers['cache-control']).toContain('no-store');
    expect(refreshRes.headers['cache-control']).toContain('private');
    expect(refreshRes.headers.etag).toBeUndefined();

    const freshToken = refreshRes.body.data.accessToken as string;

    // First /auth/me request
    const me1 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${freshToken}`);
    expect(me1.status).toBe(200);
    expect(me1.headers['cache-control']).toContain('no-store');
    expect(me1.headers['cache-control']).toContain('private');
    expect(me1.headers.etag).toBeUndefined();
    expect(me1.body.data.user.email).toBe('nocache@hisabsetu.app');

    // Second /auth/me request with conditional headers must NEVER return 304
    const me2 = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${freshToken}`)
      .set('If-None-Match', 'W/"123-abc"')
      .set('If-Modified-Since', new Date().toUTCString());
    expect(me2.status).toBe(200);
    expect(me2.body.data.user.email).toBe('nocache@hisabsetu.app');

    // Invalid token still returns 401
    const badMe = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid-token');
    expect(badMe.status).toBe(401);

    // Public /health endpoint still keeps Express ETag behavior
    const healthRes = await request(app).get('/health');
    expect(healthRes.headers.etag).toBeDefined();
  });
});
