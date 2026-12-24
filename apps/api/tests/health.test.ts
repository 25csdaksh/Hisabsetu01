import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

describe('API Health, CORS & Connectivity', () => {
  const app = createApp();

  it('GET /health and /api/v1/health return 503 degraded when database is disconnected', async () => {
    const resRoot = await request(app).get('/health');
    expect(resRoot.status).toBe(503);
    expect(resRoot.body.success).toBe(false);
    expect(resRoot.body.data.service).toBe('hisabsetu-api');
    expect(resRoot.body.data.status).toBe('degraded');
    expect(resRoot.body.data.database).toBe('disconnected');

    const resV1 = await request(app).get('/api/v1/health');
    expect(resV1.status).toBe(503);
    expect(resV1.body.data.database).toBe('disconnected');
  });

  it('allows configured frontend origin with credentials and handles OPTIONS preflight', async () => {
    const preflight = await request(app)
      .options('/api/v1/auth/register')
      .set('Origin', 'http://localhost:5173')
      .set('Access-Control-Request-Method', 'POST');

    expect(preflight.status).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');

    const viteAltPort = await request(app)
      .options('/api/v1/auth/register')
      .set('Origin', 'http://localhost:5174')
      .set('Access-Control-Request-Method', 'POST');
    expect(viteAltPort.status).toBe(204);
    expect(viteAltPort.headers['access-control-allow-origin']).toBe('http://localhost:5174');

    const disallowed = await request(app)
      .options('/api/v1/auth/register')
      .set('Origin', 'https://evil.example.com')
      .set('Access-Control-Request-Method', 'POST');
    expect(disallowed.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('returns 503 DATABASE_UNAVAILABLE on /api/v1 routes when database is disconnected', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({
      email: 'test@hisabsetu.app',
      password: 'StrongPassword123!',
    });
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });

  it('handles OPTIONS preflight for login, refresh, and me', async () => {
    for (const path of ['/api/v1/auth/login', '/api/v1/auth/refresh', '/api/v1/auth/me']) {
      const res = await request(app)
        .options(path)
        .set('Origin', 'http://localhost:5174')
        .set('Access-Control-Request-Method', 'POST');
      expect(res.status).toBe(204);
      expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5174');
      expect(res.headers['access-control-allow-credentials']).toBe('true');
    }
  });
});
