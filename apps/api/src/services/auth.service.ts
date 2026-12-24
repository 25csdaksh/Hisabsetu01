import mongoose from 'mongoose';
import {
  LOGIN_LOCK_MINUTES,
  MAX_LOGIN_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  type CurrencyCode,
} from '@hisabsetu/constants';
import type { SessionDTO, UserDTO } from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import { env } from '../config/env.js';
import { invalidateAuthCache } from '../middleware/auth.js';
import {
  AuditLogModel,
  EmailOtpModel,
  PasswordResetTokenModel,
  SecurityEventModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  type IUser,
  type IUserProfile,
} from '../models/index.js';
import {
  constantTimeEqual,
  generateNumericOtp,
  generateRandomToken,
  hmacOtp,
  sha256,
} from '../utils/crypto.js';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  TooManyRequestsError,
  UnauthorizedError,
} from '../utils/errors.js';
import {
  generateRefreshToken,
  hashPassword,
  parseDurationMs,
  signAccessToken,
  verifyPassword,
} from '../utils/jwt.js';
import { emailService } from './email.service.js';
import { notificationService } from './notification.service.js';

const OTP_EXPIRY_MIN = 5;
const MAX_OTP_ATTEMPTS = 5;
const MAX_OTP_RESENDS = 5;
const RESET_TOKEN_EXPIRY_MIN = 15;

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  deviceInfo?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function toUserDTO(user: IUser, profile?: IUserProfile | null): UserDTO {
  return {
    id: user._id.toString(),
    fullName: user.fullName,
    email: user.email,
    isEmailVerified: user.isEmailVerified,
    avatarUrl: profile?.profileImage,
    phoneNumber: profile?.phoneNumber,
    upiId: profile?.upiId,
    upiDisplayName: profile?.upiDisplayName,
    preferredCurrency: profile?.preferredCurrency ?? 'INR',
    language: profile?.preferredLanguage ?? 'en',
    theme: profile?.theme ?? 'light',
    dateFormat: profile?.dateFormat ?? 'DD/MM/YYYY',
    timeFormat: profile?.timeFormat ?? '12h',
    firstDayOfWeek: profile?.firstDayOfWeek ?? 'monday',
    defaultWalletId: profile?.defaultWalletId?.toString(),
    notificationPreferences: {
      inAppEnabled: profile?.notificationPreferences?.inAppEnabled ?? true,
      pushEnabled: profile?.notificationPreferences?.pushEnabled ?? true,
      emailEnabled: profile?.notificationPreferences?.emailEnabled ?? true,
      expenseAlerts: profile?.notificationPreferences?.expenseAlerts ?? true,
      groupAlerts: profile?.notificationPreferences?.groupAlerts ?? true,
      settlementAlerts: profile?.notificationPreferences?.settlementAlerts ?? true,
      securityAlerts: profile?.notificationPreferences?.securityAlerts ?? true,
      receiptAlerts: profile?.notificationPreferences?.receiptAlerts ?? true,
      reminderAlerts: profile?.notificationPreferences?.reminderAlerts ?? true,
      quietHoursStart: profile?.notificationPreferences?.quietHoursStart,
      quietHoursEnd: profile?.notificationPreferences?.quietHoursEnd,
      timezone: profile?.timezone ?? 'Asia/Kolkata',
      notificationLanguage: profile?.notificationPreferences?.notificationLanguage ?? 'en',
    },
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

async function recordSecurityEvent(params: {
  userId?: mongoose.Types.ObjectId | string;
  email?: string;
  eventType:
    | 'login_success'
    | 'login_failed'
    | 'otp_verified'
    | 'otp_failed'
    | 'password_reset_requested'
    | 'password_reset_completed'
    | 'session_created'
    | 'session_revoked'
    | 'refresh_reuse_detected'
    | 'suspicious_attempt';
  meta?: RequestMeta;
  metadata?: Record<string, unknown>;
}) {
  await SecurityEventModel.create({
    userId: params.userId,
    email: params.email,
    eventType: params.eventType,
    ipAddress: params.meta?.ipAddress,
    userAgent: params.meta?.userAgent,
    metadata: params.metadata,
  });
}

export const authService = {
  async register(
    input: {
      fullName: string;
      email: string;
      password: string;
      phoneNumber?: string;
      preferredCurrency?: CurrencyCode;
    },
    meta: RequestMeta
  ) {
    const normalized = normalizeEmail(input.email);
    const existing = await UserModel.findOne({ normalizedEmail: normalized }).lean();
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await hashPassword(input.password);
    const otp = generateNumericOtp(6);
    const otpHash = hmacOtp(otp, normalized);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MIN * 60 * 1000);

    const { user, profile } = await runWithTransaction(async (session) => {
      const [createdUser] = await UserModel.create(
        [
          {
            fullName: input.fullName.trim(),
            email: input.email.trim(),
            normalizedEmail: normalized,
            passwordHash,
            isEmailVerified: false,
            accountStatus: 'active',
            role: 'user',
          },
        ],
        { session: session ?? undefined }
      );

      const [createdProfile] = await UserProfileModel.create(
        [
          {
            userId: createdUser._id,
            phoneNumber: input.phoneNumber,
            preferredCurrency: input.preferredCurrency ?? 'INR',
            preferredLanguage: 'en',
            timezone: 'Asia/Kolkata',
          },
        ],
        { session: session ?? undefined }
      );

      await EmailOtpModel.create(
        [
          {
            userId: createdUser._id,
            email: normalized,
            otpHash,
            purpose: 'verify_email',
            expiresAt,
            lastSentAt: new Date(),
            resendCount: 0,
            attempts: 0,
          },
        ],
        { session: session ?? undefined }
      );

      await AuditLogModel.create(
        [
          {
            userId: createdUser._id,
            action: 'USER_REGISTERED',
            resourceType: 'User',
            resourceId: createdUser._id.toString(),
            ipAddress: meta.ipAddress,
          },
        ],
        { session: session ?? undefined }
      );

      return { user: createdUser, profile: createdProfile };
    });

    const emailResult = await emailService.sendVerificationOtp({
      toEmail: user.email,
      fullName: user.fullName,
      otp,
      expiryMinutes: OTP_EXPIRY_MIN,
    });

    return {
      user: toUserDTO(user, profile),
      verificationEmailSent: emailResult.sent,
    };
  },

  async verifyEmail(input: { email: string; otp: string }, meta: RequestMeta) {
    const normalized = normalizeEmail(input.email);
    const user = await UserModel.findOne({ normalizedEmail: normalized });
    if (!user) {
      throw new BadRequestError('Invalid verification code or email');
    }

    if (user.isEmailVerified) {
      return { verified: true };
    }

    const otpRecord = await EmailOtpModel.findOne({
      userId: user._id,
      email: normalized,
      purpose: 'verify_email',
      consumedAt: { $exists: false },
    }).sort({ createdAt: -1 });

    if (!otpRecord) {
      throw new BadRequestError('No active verification code found. Please request a new one.');
    }

    if (otpRecord.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Verification code has expired. Please request a new one.');
    }

    if (otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
      throw new TooManyRequestsError(
        'Maximum verification attempts exceeded. Please request a new code.'
      );
    }

    const providedHash = hmacOtp(input.otp, normalized);
    if (!constantTimeEqual(providedHash, otpRecord.otpHash)) {
      otpRecord.attempts += 1;
      await otpRecord.save();
      await recordSecurityEvent({
        userId: user._id,
        email: normalized,
        eventType: 'otp_failed',
        meta,
      });
      throw new BadRequestError('Invalid verification code');
    }

    await runWithTransaction(async (session) => {
      otpRecord.consumedAt = new Date();
      await otpRecord.save({ session: session ?? undefined });

      user.isEmailVerified = true;
      await user.save({ session: session ?? undefined });
    });

    await recordSecurityEvent({
      userId: user._id,
      email: normalized,
      eventType: 'otp_verified',
      meta,
    });

    void emailService.sendWelcomeEmail({ toEmail: user.email, fullName: user.fullName });

    return { verified: true };
  },

  async resendVerification(input: { email: string }) {
    const normalized = normalizeEmail(input.email);
    const user = await UserModel.findOne({ normalizedEmail: normalized });

    // Prevent account enumeration for unknown/already-verified emails
    if (!user || user.isEmailVerified || user.accountStatus !== 'active') {
      return { sent: true };
    }

    const latestOtp = await EmailOtpModel.findOne({
      userId: user._id,
      purpose: 'verify_email',
    }).sort({ createdAt: -1 });

    if (latestOtp) {
      const elapsedSec = (Date.now() - latestOtp.lastSentAt.getTime()) / 1000;
      if (elapsedSec < OTP_RESEND_COOLDOWN_SECONDS) {
        const waitSec = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - elapsedSec);
        throw new TooManyRequestsError(`Please wait ${waitSec} seconds before requesting another OTP`);
      }
      if (latestOtp.resendCount >= MAX_OTP_RESENDS) {
        throw new TooManyRequestsError('Maximum OTP resend limit reached. Please try again later.');
      }
    }

    const otp = generateNumericOtp(6);
    const otpHash = hmacOtp(otp, normalized);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MIN * 60 * 1000);

    await EmailOtpModel.updateMany(
      { userId: user._id, purpose: 'verify_email', consumedAt: { $exists: false } },
      { $set: { consumedAt: new Date() } }
    );

    await EmailOtpModel.create({
      userId: user._id,
      email: normalized,
      otpHash,
      purpose: 'verify_email',
      expiresAt,
      lastSentAt: new Date(),
      resendCount: (latestOtp?.resendCount ?? 0) + 1,
      attempts: 0,
    });

    const emailResult = await emailService.sendVerificationOtp({
      toEmail: user.email,
      fullName: user.fullName,
      otp,
      expiryMinutes: OTP_EXPIRY_MIN,
    });

    return { sent: emailResult.sent };
  },

  async login(
    input: { email: string; password: string; rememberDevice?: boolean },
    meta: RequestMeta
  ) {
    const normalized = normalizeEmail(input.email);
    const user = await UserModel.findOne({ normalizedEmail: normalized }).select(
      '+passwordHash +failedLoginAttempts +lockUntil'
    );

    if (!user) {
      await recordSecurityEvent({
        email: normalized,
        eventType: 'login_failed',
        meta,
        metadata: { reason: 'unknown_account' },
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (user.accountStatus !== 'active') {
      throw new ForbiddenError('Account is not active');
    }

    if (user.lockUntil && user.lockUntil.getTime() > Date.now()) {
      await recordSecurityEvent({
        userId: user._id,
        email: normalized,
        eventType: 'suspicious_attempt',
        meta,
        metadata: { reason: 'account_locked' },
      });
      throw new TooManyRequestsError(
        'Account temporarily locked due to multiple failed login attempts. Try again later.'
      );
    }

    const passwordValid = await verifyPassword(input.password, user.passwordHash);
    if (!passwordValid) {
      const nextAttempts = (user.failedLoginAttempts ?? 0) + 1;
      const update: Record<string, unknown> = { failedLoginAttempts: nextAttempts };
      if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
        update.lockUntil = new Date(Date.now() + LOGIN_LOCK_MINUTES * 60 * 1000);
      }
      await UserModel.updateOne({ _id: user._id }, { $set: update });

      await recordSecurityEvent({
        userId: user._id,
        email: normalized,
        eventType: 'login_failed',
        meta,
        metadata: { attempts: nextAttempts },
      });
      throw new UnauthorizedError('Invalid email or password');
    }

    if (!user.isEmailVerified) {
      throw new AppError(
        403,
        'EMAIL_NOT_VERIFIED',
        'Please verify your email address before signing in'
      );
    }

    const rememberDevice = input.rememberDevice !== false;
    const refreshToken = generateRefreshToken();
    const refreshTokenHash = sha256(refreshToken);
    const tokenFamilyId = generateRandomToken(16);
    const refreshDurationMs = rememberDevice
      ? parseDurationMs(env.JWT_REFRESH_EXPIRES_IN)
      : 12 * 60 * 60 * 1000;
    const refreshExpiresAt = new Date(Date.now() + refreshDurationMs);

    const session = await SessionModel.create({
      userId: user._id,
      refreshTokenHash,
      tokenFamilyId,
      deviceInfo: meta.deviceInfo,
      userAgent: meta.userAgent,
      ipAddress: meta.ipAddress,
      rememberDevice,
      expiresAt: refreshExpiresAt,
      lastUsedAt: new Date(),
    });

    await UserModel.updateOne(
      { _id: user._id },
      { $set: { failedLoginAttempts: 0, lastLoginAt: new Date() }, $unset: { lockUntil: 1 } }
    );

    const profile = await UserProfileModel.findOne({ userId: user._id });
    const access = signAccessToken({
      sub: user._id.toString(),
      role: user.role,
      sid: session._id.toString(),
    });

    await Promise.all([
      recordSecurityEvent({
        userId: user._id,
        email: normalized,
        eventType: 'login_success',
        meta,
      }),
      recordSecurityEvent({
        userId: user._id,
        email: normalized,
        eventType: 'session_created',
        meta,
        metadata: { sessionId: session._id.toString() },
      }),
    ]);

    return {
      user: toUserDTO(user, profile),
      accessToken: access.token,
      refreshToken,
      rememberDevice,
      expiresIn: access.expiresInSeconds,
    };
  },

  async refresh(refreshToken: string, meta: RequestMeta) {
    if (!refreshToken) {
      throw new UnauthorizedError('Refresh token is required');
    }

    const currentHash = sha256(refreshToken);
    const session = await SessionModel.findOne({ refreshTokenHash: currentHash });

    if (!session) {
      throw new UnauthorizedError('Invalid refresh token');
    }

    // Reuse detection: if session was already revoked, revoke entire token family
    if (session.revokedAt) {
      await SessionModel.updateMany(
        { tokenFamilyId: session.tokenFamilyId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } }
      );
      invalidateAuthCache(session.userId.toString());
      await recordSecurityEvent({
        userId: session.userId,
        eventType: 'refresh_reuse_detected',
        meta,
        metadata: { tokenFamilyId: session.tokenFamilyId, sessionId: session._id.toString() },
      });
      throw new UnauthorizedError('Refresh token reuse detected; session family revoked');
    }

    if (session.expiresAt.getTime() <= Date.now()) {
      session.revokedAt = new Date();
      await session.save();
      throw new UnauthorizedError('Refresh token has expired');
    }

    const user = await UserModel.findById(session.userId).select('role accountStatus');
    if (!user || user.accountStatus !== 'active') {
      throw new UnauthorizedError('Account is inactive');
    }

    const rememberDevice = session.rememberDevice !== false;
    const nextRefreshToken = generateRefreshToken();
    const nextRefreshHash = sha256(nextRefreshToken);
    const refreshDurationMs = rememberDevice
      ? parseDurationMs(env.JWT_REFRESH_EXPIRES_IN)
      : 12 * 60 * 60 * 1000;
    const nextExpiresAt = new Date(Date.now() + refreshDurationMs);

    // Atomic conditional update prevents concurrent refresh race conditions
    const rotated = await SessionModel.findOneAndUpdate(
      {
        _id: session._id,
        refreshTokenHash: currentHash,
        revokedAt: { $exists: false },
      },
      {
        $set: {
          refreshTokenHash: nextRefreshHash,
          expiresAt: nextExpiresAt,
          lastUsedAt: new Date(),
          ipAddress: meta.ipAddress ?? session.ipAddress,
          userAgent: meta.userAgent ?? session.userAgent,
        },
      },
      { new: true }
    );

    if (!rotated) {
      // Another concurrent request rotated this token; revoke family for safety
      await SessionModel.updateMany(
        { tokenFamilyId: session.tokenFamilyId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } }
      );
      invalidateAuthCache(session.userId.toString());
      throw new UnauthorizedError('Concurrent refresh detected; please sign in again');
    }

    const access = signAccessToken({
      sub: user._id.toString(),
      role: user.role,
      sid: rotated._id.toString(),
    });

    return {
      accessToken: access.token,
      refreshToken: nextRefreshToken,
      rememberDevice,
      expiresIn: access.expiresInSeconds,
    };
  },

  async logout(params: { refreshToken?: string; sessionId?: string; userId?: string }, meta: RequestMeta) {
    if (params.refreshToken) {
      const hash = sha256(params.refreshToken);
      const session = await SessionModel.findOneAndUpdate(
        { refreshTokenHash: hash, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } }
      );
      if (session) {
        invalidateAuthCache(session.userId.toString(), session._id.toString());
        await recordSecurityEvent({
          userId: session.userId,
          eventType: 'session_revoked',
          meta,
          metadata: { sessionId: session._id.toString(), reason: 'logout' },
        });
      }
      return;
    }

    if (params.sessionId && params.userId) {
      invalidateAuthCache(params.userId, params.sessionId);
      await SessionModel.updateOne(
        { _id: params.sessionId, userId: params.userId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } }
      );
    }
  },

  async logoutAll(userId: string, meta: RequestMeta) {
    invalidateAuthCache(userId);
    const result = await SessionModel.updateMany(
      { userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );
    await recordSecurityEvent({
      userId,
      eventType: 'session_revoked',
      meta,
      metadata: { reason: 'logout_all', revokedCount: result.modifiedCount },
    });
    return { revokedCount: result.modifiedCount };
  },

  async forgotPassword(input: { email: string }, meta: RequestMeta) {
    const normalized = normalizeEmail(input.email);
    const user = await UserModel.findOne({ normalizedEmail: normalized });

    if (!user || user.accountStatus !== 'active') {
      return { requested: true };
    }

    const rawToken = generateRandomToken(32);
    const tokenHash = sha256(rawToken);
    const expiresAt = new Date(Date.now() + RESET_TOKEN_EXPIRY_MIN * 60 * 1000);

    await PasswordResetTokenModel.updateMany(
      { userId: user._id, usedAt: { $exists: false } },
      { $set: { usedAt: new Date() } }
    );

    await PasswordResetTokenModel.create({
      userId: user._id,
      tokenHash,
      expiresAt,
    });

    await recordSecurityEvent({
      userId: user._id,
      email: normalized,
      eventType: 'password_reset_requested',
      meta,
    });

    const resetUrl = `${env.WEB_URL.replace(/\/$/, '')}/reset-password?token=${rawToken}`;
    await emailService.sendPasswordResetEmail({
      toEmail: user.email,
      fullName: user.fullName,
      resetUrl,
      expiryMinutes: RESET_TOKEN_EXPIRY_MIN,
    });

    return { requested: true };
  },

  async resetPassword(input: { token: string; password: string }, meta: RequestMeta) {
    const tokenHash = sha256(input.token);
    const record = await PasswordResetTokenModel.findOne({ tokenHash });

    if (!record || record.usedAt) {
      throw new BadRequestError('Invalid or already used password reset token');
    }

    if (record.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Password reset token has expired');
    }

    const user = await UserModel.findById(record.userId);
    if (!user || user.accountStatus !== 'active') {
      throw new BadRequestError('Account not found or inactive');
    }

    const passwordHash = await hashPassword(input.password);

    await runWithTransaction(async (session) => {
      record.usedAt = new Date();
      await record.save({ session: session ?? undefined });

      user.passwordHash = passwordHash;
      user.failedLoginAttempts = 0;
      user.lockUntil = undefined;
      await user.save({ session: session ?? undefined });

      await SessionModel.updateMany(
        { userId: user._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        { session: session ?? undefined }
      );
    });
    invalidateAuthCache(user._id.toString());

    await recordSecurityEvent({
      userId: user._id,
      email: user.normalizedEmail,
      eventType: 'password_reset_completed',
      meta,
    });

    void emailService.sendPasswordChangedNotification({
      toEmail: user.email,
      fullName: user.fullName,
    });

    void notificationService
      .notifyUser({
        userId: user._id.toString(),
        type: 'security_alert',
        title: 'Password Reset Completed',
        message: 'Your password was reset and all active sessions were signed out.',
        priority: 'high',
        idempotencyKey: `pwd_reset_${record._id.toString()}`,
      })
      .catch(() => undefined);

    return { reset: true };
  },

  async getMe(userId: string): Promise<UserDTO> {
    const [user, profile] = await Promise.all([
      UserModel.findById(userId),
      UserProfileModel.findOne({ userId }),
    ]);

    if (!user || user.accountStatus !== 'active') {
      throw new NotFoundError('User not found');
    }

    return toUserDTO(user, profile);
  },

  async getSessions(userId: string, currentSessionId: string): Promise<SessionDTO[]> {
    const sessions = await SessionModel.find({
      userId,
      revokedAt: { $exists: false },
      expiresAt: { $gt: new Date() },
    })
      .sort({ lastUsedAt: -1 })
      .lean();

    return sessions.map((s) => ({
      id: s._id.toString(),
      deviceInfo: s.deviceInfo,
      userAgent: s.userAgent,
      ipAddress: s.ipAddress,
      lastUsedAt: s.lastUsedAt.toISOString(),
      expiresAt: s.expiresAt.toISOString(),
      createdAt: s.createdAt.toISOString(),
      isCurrent: s._id.toString() === currentSessionId,
    }));
  },

  async revokeSession(userId: string, sessionId: string, meta: RequestMeta): Promise<void> {
    if (!mongoose.isValidObjectId(sessionId)) {
      throw new BadRequestError('Invalid session ID');
    }

    const session = await SessionModel.findOneAndUpdate(
      { _id: sessionId, userId, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );

    if (!session) {
      throw new NotFoundError('Active session not found');
    }

    invalidateAuthCache(userId, sessionId);

    await recordSecurityEvent({
      userId,
      eventType: 'session_revoked',
      meta,
      metadata: { sessionId, reason: 'manual_revoke' },
    });
  },
};
