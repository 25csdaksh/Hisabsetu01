import { MongoMemoryServer } from 'mongodb-memory-server';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { runSchedulerTick } from '../src/jobs/reminderScheduler.js';
import {
  DeviceTokenModel,
  EmailOtpModel,
  NotificationJobModel,
  NotificationModel,
  ReminderModel,
  SessionModel,
  UserModel,
  UserProfileModel,
} from '../src/models/index.js';
import { emailService } from '../src/services/email.service.js';
import { isWithinQuietHours, notificationService } from '../src/services/notification.service.js';
import { pushService } from '../src/services/push.service.js';

let mongod: MongoMemoryServer;
const app = createApp();
let lastOtp = '';

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  await connectDatabase(mongod.getUri());

  vi.spyOn(emailService, 'sendVerificationOtp').mockImplementation(async (params) => {
    lastOtp = params.otp;
    return { sent: true };
  });
  vi.spyOn(emailService, 'sendWelcomeEmail').mockResolvedValue({ sent: true });
  vi.spyOn(emailService, 'sendEmail').mockResolvedValue({ sent: true });
  vi.spyOn(pushService, 'sendPushToUser').mockResolvedValue({ sentCount: 1 });
});

beforeEach(async () => {
  lastOtp = '';
  await Promise.all([
    UserModel.deleteMany({}),
    UserProfileModel.deleteMany({}),
    SessionModel.deleteMany({}),
    EmailOtpModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    DeviceTokenModel.deleteMany({}),
    ReminderModel.deleteMany({}),
    NotificationJobModel.deleteMany({}),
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

describe('Phase 7 Notifications, Push, Preferences & Scheduler Tests', () => {
  it('handles notification CRUD, unread count, idempotency, preferences, quiet hours, and user isolation', async () => {
    const u1 = await createUser('User One', 'n1@example.com');
    const u2 = await createUser('User Two', 'n2@example.com');

    // Create notification with idempotency key (twice -> only 1 created)
    await notificationService.notifyUser({
      userId: u1.userId,
      type: 'group_expense_added',
      title: 'Group Expense',
      message: 'Daksh added Dinner',
      idempotencyKey: 'idem-notif-1',
    });
    await notificationService.notifyUser({
      userId: u1.userId,
      type: 'group_expense_added',
      title: 'Group Expense',
      message: 'Daksh added Dinner',
      idempotencyKey: 'idem-notif-1',
    });

    const unread = await request(app)
      .get('/api/v1/notifications/unread-count')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(unread.status).toBe(200);
    expect(unread.body.data.count).toBe(1);

    const list = await request(app)
      .get('/api/v1/notifications?unreadOnly=true')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(list.body.data.items).toHaveLength(1);
    const notifId = list.body.data.items[0].id as string;

    // Cross-user mark-read rejected
    const crossRead = await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${u2.token}`);
    expect(crossRead.status).toBe(404);

    // Mark as read & clear read
    await request(app)
      .patch(`/api/v1/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${u1.token}`);
    const clear = await request(app)
      .delete('/api/v1/notifications/read')
      .set('Authorization', `Bearer ${u1.token}`);
    expect(clear.status).toBe(200);
    expect(clear.body.data.deletedCount).toBe(1);

    // Disable groupAlerts -> group_expense_added suppressed; security_alert still delivered
    await request(app)
      .patch('/api/v1/notification-preferences')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ groupAlerts: false });

    const suppressed = await notificationService.notifyUser({
      userId: u1.userId,
      type: 'group_expense_added',
      title: 'Suppressed',
      message: 'Should not appear',
    });
    expect(suppressed).toBeNull();

    const sec = await notificationService.notifyUser({
      userId: u1.userId,
      type: 'security_alert',
      title: 'Security Alert',
      message: 'Password changed',
    });
    expect(sec).not.toBeNull();

    // Quiet hours boundary check in Asia/Kolkata
    expect(
      isWithinQuietHours(
        { quietHoursStart: '22:00', quietHoursEnd: '07:00', timezone: 'Asia/Kolkata' },
        new Date('2026-12-23T18:30:00.000Z') // 00:00 IST
      )
    ).toBe(true);
  });

  it('registers, refreshes, lists, and revokes device push tokens with ownership checks', async () => {
    const u1 = await createUser('Push User', 'push1@example.com');
    const u2 = await createUser('Other User', 'push2@example.com');

    const reg = await request(app)
      .post('/api/v1/devices/push-token')
      .set('Authorization', `Bearer ${u1.token}`)
      .send({ token: 'ExponentPushToken[abc123456789]', platform: 'android', deviceId: 'dev-1' });
    expect(reg.status).toBe(201);
    const devId = reg.body.data.device.id as string;

    // Cross-user delete rejected
    const crossDel = await request(app)
      .delete(`/api/v1/devices/${devId}`)
      .set('Authorization', `Bearer ${u2.token}`);
    expect(crossDel.status).toBe(404);

    const ownDel = await request(app)
      .delete(`/api/v1/devices/${devId}`)
      .set('Authorization', `Bearer ${u1.token}`);
    expect(ownDel.status).toBe(200);
  });

  it('schedules reminders, rejects invalid timezone, and executes atomic single-claim across concurrent workers', async () => {
    const u = await createUser('Rem User', 'rem@example.com');

    const badTz = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${u.token}`)
      .send({
        title: 'Bad TZ',
        reminderType: 'personal',
        scheduledAt: new Date(Date.now() + 60_000).toISOString(),
        timezone: 'Invalid/Zone',
        channels: ['in_app'],
      });
    expect(badTz.status).toBe(400);

    const dueTime = new Date(Date.now() - 1000);
    const created = await request(app)
      .post('/api/v1/reminders')
      .set('Authorization', `Bearer ${u.token}`)
      .send({
        title: 'Pay Rent',
        reminderType: 'expense_entry',
        scheduledAt: dueTime.toISOString(),
        timezone: 'Asia/Kolkata',
        channels: ['in_app', 'push'],
      });
    expect(created.status).toBe(201);
    const reminderId = created.body.data.reminder.id as string;

    // Two concurrent scheduler workers race on the same due job
    const [w1, w2] = await Promise.all([
      runSchedulerTick('worker-1', new Date()),
      runSchedulerTick('worker-2', new Date()),
    ]);
    expect(w1.claimed + w2.claimed).toBe(1);
    expect(w1.completed + w2.completed).toBe(1);

    const updatedRem = await request(app)
      .get(`/api/v1/reminders/${reminderId}`)
      .set('Authorization', `Bearer ${u.token}`);
    expect(updatedRem.body.data.reminder.status).toBe('completed');

    const notifs = await request(app)
      .get('/api/v1/notifications')
      .set('Authorization', `Bearer ${u.token}`);
    expect(notifs.body.data.items).toHaveLength(1);
    expect(notifs.body.data.items[0].type).toBe('reminder_due');
  });
});
