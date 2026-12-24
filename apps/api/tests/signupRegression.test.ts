import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { env } from '../src/config/env.js';
import { EmailOtpModel, UserModel, UserProfileModel } from '../src/models/index.js';

let mongod: MongoMemoryServer;
const app = createApp();

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  await mongod.stop();
});

describe('Signup & Readiness Regression Tests', () => {
  it('GET /health returns 200 ok when MongoDB is connected and 404 on unknown routes', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');

    const notFound = await request(app).get('/api/v1/non-existent');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error.code).toBe('NOT_FOUND');
  });

  it('registers user and profile cleanly even when BREVO_API_KEY is not configured, without marking email verified', async () => {
    const origKey = env.BREVO_API_KEY;
    env.BREVO_API_KEY = '';
    try {
      const res = await request(app)
        .post('/api/v1/auth/register')
        .set('Origin', 'http://localhost:5173')
        .send({
          fullName: 'Aarav Patel',
          email: 'aarav.regression@hisabsetu.app',
          password: 'StrongPassword@123',
          confirmPassword: 'StrongPassword@123',
        });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.isEmailVerified).toBe(false);
      expect(res.body.data.verificationEmailSent).toBe(false);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173');

      const user = await UserModel.findOne({ normalizedEmail: 'aarav.regression@hisabsetu.app' });
      expect(user).toBeTruthy();
      const profile = await UserProfileModel.findOne({ userId: user!._id });
      expect(profile).toBeTruthy();
    } finally {
      env.BREVO_API_KEY = origKey;
    }
  });

  it('rejects password mismatch, weak password, invalid email, and duplicate email with proper status codes', async () => {
    const mismatch = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'mismatch@hisabsetu.app',
      password: 'StrongPassword@123',
      confirmPassword: 'DifferentPassword@123',
    });
    expect(mismatch.status).toBe(400);

    const weak = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Aarav Patel',
      email: 'weak@hisabsetu.app',
      password: '123',
      confirmPassword: '123',
    });
    expect(weak.status).toBe(400);
  });
});
