import mongoose from 'mongoose';
import type {
  CurrencyCode,
  FirstDayOfWeek,
  LanguageCode,
  ThemePreference,
} from '@hisabsetu/constants';
import type { SecurityEventDTO, SettingsDTO, UserDTO } from '@hisabsetu/shared';
import { runWithTransaction } from '../config/database.js';
import { invalidateAuthCache } from '../middleware/auth.js';
import {
  AuditLogModel,
  BackupModel,
  DeviceTokenModel,
  EmailOtpModel,
  ExpenseCategoryModel,
  ExpenseModel,
  ExportJobModel,
  GroupMemberModel,
  NotificationModel,
  PasswordResetTokenModel,
  ReceiptScanModel,
  ReminderModel,
  SecurityEventModel,
  SessionModel,
  UserModel,
  UserProfileModel,
  WalletModel,
  WalletTransferModel,
  type IUser,
  type IUserProfile,
} from '../models/index.js';
import {
  constantTimeEqual,
  generateNumericOtp,
  hmacOtp,
} from '../utils/crypto.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors.js';
import { hashPassword, verifyPassword } from '../utils/jwt.js';
import { validateTimeZone } from '../utils/timezone.js';
import { normalizeEmail, type RequestMeta } from './auth.service.js';
import { emailService } from './email.service.js';
import { notificationService } from './notification.service.js';
import { storageService } from './storage.service.js';

const OTP_EXPIRY_MIN = 5;
const MAX_OTP_ATTEMPTS = 5;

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

async function getUserAndProfile(userId: string, includePasswordHash = false) {
  const userQuery = includePasswordHash
    ? UserModel.findById(userId).select('+passwordHash')
    : UserModel.findById(userId);
  const [user, profile] = await Promise.all([
    userQuery,
    UserProfileModel.findOne({ userId }),
  ]);
  if (!user || user.accountStatus === 'deleted') {
    throw new NotFoundError('User not found');
  }
  return { user, profile };
}

export const settingsService = {
  async getSettings(userId: string, currentSessionId?: string): Promise<SettingsDTO> {
    const [{ user, profile }, sessions, events] = await Promise.all([
      getUserAndProfile(userId),
      SessionModel.find({
        userId,
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      })
        .sort({ lastUsedAt: -1 })
        .lean(),
      SecurityEventModel.find({ userId }).sort({ createdAt: -1 }).limit(20).lean(),
    ]);

    return {
      user: toUserDTO(user, profile),
      activeSessions: sessions.map((s) => ({
        id: s._id.toString(),
        deviceInfo: s.deviceInfo,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress,
        lastUsedAt: s.lastUsedAt.toISOString(),
        createdAt: s.createdAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        isCurrent: currentSessionId ? s._id.toString() === currentSessionId : false,
      })),
      recentSecurityEvents: events.map(
        (e): SecurityEventDTO => ({
          id: e._id.toString(),
          eventType: e.eventType,
          ipAddress: e.ipAddress,
          userAgent: e.userAgent,
          createdAt: e.createdAt.toISOString(),
        })
      ),
    };
  },

  async updateProfile(
    userId: string,
    input: {
      fullName?: string;
      phoneNumber?: string | null;
      avatarUrl?: string | null;
      upiId?: string | null;
      upiDisplayName?: string | null;
    }
  ): Promise<UserDTO> {
    const { user } = await getUserAndProfile(userId);

    if (input.fullName !== undefined) {
      user.fullName = input.fullName.trim();
      await user.save();
    }

    const profileUpdate: Record<string, unknown> = {};
    const profileUnset: Record<string, unknown> = {};
    if (input.phoneNumber !== undefined) {
      if (input.phoneNumber === null || input.phoneNumber === '') {
        profileUnset.phoneNumber = 1;
      } else {
        profileUpdate.phoneNumber = input.phoneNumber.trim();
      }
    }
    if (input.avatarUrl !== undefined) {
      if (input.avatarUrl === null || input.avatarUrl === '') {
        profileUnset.profileImage = 1;
      } else {
        profileUpdate.profileImage = input.avatarUrl.trim();
      }
    }
    if (input.upiId !== undefined) {
      if (input.upiId === null || input.upiId === '') {
        profileUnset.upiId = 1;
      } else {
        profileUpdate.upiId = input.upiId.trim();
      }
    }
    if (input.upiDisplayName !== undefined) {
      if (input.upiDisplayName === null || input.upiDisplayName === '') {
        profileUnset.upiDisplayName = 1;
      } else {
        profileUpdate.upiDisplayName = input.upiDisplayName.trim();
      }
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(profileUpdate).length) updateDoc.$set = profileUpdate;
    if (Object.keys(profileUnset).length) updateDoc.$unset = profileUnset;

    const profile =
      Object.keys(updateDoc).length > 0
        ? await UserProfileModel.findOneAndUpdate({ userId }, updateDoc, {
            new: true,
            upsert: true,
          })
        : await UserProfileModel.findOne({ userId });

    return toUserDTO(user, profile);
  },

  async requestEmailChange(
    userId: string,
    input: { newEmail: string; currentPassword: string },
    meta?: RequestMeta
  ): Promise<{ verificationEmailSent: boolean }> {
    const { user } = await getUserAndProfile(userId, true);

    const passwordValid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!passwordValid) {
      await SecurityEventModel.create({
        userId: user._id,
        email: user.normalizedEmail,
        eventType: 'suspicious_attempt',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { action: 'email_change_wrong_password' },
      });
      throw new UnauthorizedError('Current password is incorrect');
    }

    const normalizedNew = normalizeEmail(input.newEmail);
    if (normalizedNew === user.normalizedEmail) {
      throw new BadRequestError('New email must be different from your current email');
    }

    const existing = await UserModel.findOne({ normalizedEmail: normalizedNew }).lean();
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const otp = generateNumericOtp(6);
    const otpHash = hmacOtp(otp, normalizedNew);
    const expiresAt = new Date(Date.now() + OTP_EXPIRY_MIN * 60 * 1000);

    await EmailOtpModel.updateMany(
      { userId: user._id, purpose: 'change_email', consumedAt: { $exists: false } },
      { $set: { consumedAt: new Date() } }
    );

    await EmailOtpModel.create({
      userId: user._id,
      email: normalizedNew,
      otpHash,
      purpose: 'change_email',
      expiresAt,
      lastSentAt: new Date(),
    });

    const emailResult = await emailService.sendVerificationOtp({
      toEmail: normalizedNew,
      fullName: user.fullName,
      otp,
      expiryMinutes: OTP_EXPIRY_MIN,
    });

    return { verificationEmailSent: emailResult.sent };
  },

  async verifyEmailChange(
    userId: string,
    input: { newEmail: string; otp: string },
    currentSessionId?: string,
    meta?: RequestMeta
  ): Promise<UserDTO> {
    const normalizedNew = normalizeEmail(input.newEmail);
    const otpRecord = await EmailOtpModel.findOne({
      userId,
      email: normalizedNew,
      purpose: 'change_email',
      consumedAt: { $exists: false },
    }).sort({ createdAt: -1 });

    if (!otpRecord || otpRecord.expiresAt.getTime() < Date.now()) {
      throw new BadRequestError('Verification code is invalid or expired');
    }
    if (otpRecord.attempts >= MAX_OTP_ATTEMPTS) {
      throw new BadRequestError('Maximum verification attempts exceeded');
    }

    const expectedHash = hmacOtp(input.otp, normalizedNew);
    if (!constantTimeEqual(otpRecord.otpHash, expectedHash)) {
      await EmailOtpModel.updateOne({ _id: otpRecord._id }, { $inc: { attempts: 1 } });
      throw new BadRequestError('Invalid verification code');
    }

    const existing = await UserModel.findOne({
      normalizedEmail: normalizedNew,
      _id: { $ne: new mongoose.Types.ObjectId(userId) },
    }).lean();
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const updated = await runWithTransaction(async (session) => {
      const u = await UserModel.findByIdAndUpdate(
        userId,
        {
          $set: {
            email: input.newEmail.trim(),
            normalizedEmail: normalizedNew,
            isEmailVerified: true,
          },
        },
        { new: true, session: session ?? undefined }
      );
      if (!u) throw new NotFoundError('User not found');

      await EmailOtpModel.updateOne(
        { _id: otpRecord._id },
        { $set: { consumedAt: new Date() } },
        { session: session ?? undefined }
      );

      const revokeFilter: Record<string, unknown> = {
        userId: u._id,
        revokedAt: { $exists: false },
      };
      if (currentSessionId && mongoose.isValidObjectId(currentSessionId)) {
        revokeFilter._id = { $ne: new mongoose.Types.ObjectId(currentSessionId) };
      }
      await SessionModel.updateMany(
        revokeFilter,
        { $set: { revokedAt: new Date() } },
        { session: session ?? undefined }
      );
      invalidateAuthCache(userId);

      await SecurityEventModel.create(
        [
          {
            userId: u._id,
            email: normalizedNew,
            eventType: 'otp_verified',
            ipAddress: meta?.ipAddress,
            userAgent: meta?.userAgent,
            metadata: { action: 'email_changed' },
          },
        ],
        { session: session ?? undefined }
      );

      return u;
    });

    const profile = await UserProfileModel.findOne({ userId });
    await notificationService
      .notifyUser({
        userId,
        type: 'security_alert',
        title: 'Email address updated',
        message: `Your account email was updated to ${normalizedNew}.`,
        actionUrl: '/settings',
        priority: 'high',
        idempotencyKey: `email_changed:${otpRecord._id.toString()}`,
      })
      .catch(() => undefined);

    return toUserDTO(updated, profile);
  },

  async updateAppearance(userId: string, input: { theme: ThemePreference }): Promise<UserDTO> {
    const { user } = await getUserAndProfile(userId);
    const profile = await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set: { theme: input.theme } },
      { new: true, upsert: true }
    );
    return toUserDTO(user, profile);
  },

  async updateLocale(
    userId: string,
    input: {
      language?: LanguageCode;
      timezone?: string;
      dateFormat?: string;
      timeFormat?: '12h' | '24h';
      firstDayOfWeek?: FirstDayOfWeek;
    }
  ): Promise<UserDTO> {
    const { user } = await getUserAndProfile(userId);
    const updates: Record<string, unknown> = {};
    if (input.language !== undefined) updates.preferredLanguage = input.language;
    if (input.timezone !== undefined) updates.timezone = validateTimeZone(input.timezone);
    if (input.dateFormat !== undefined) updates.dateFormat = input.dateFormat;
    if (input.timeFormat !== undefined) updates.timeFormat = input.timeFormat;
    if (input.firstDayOfWeek !== undefined) updates.firstDayOfWeek = input.firstDayOfWeek;

    const profile = await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set: updates },
      { new: true, upsert: true }
    );
    return toUserDTO(user, profile);
  },

  async updateCurrency(
    userId: string,
    input: { preferredCurrency: CurrencyCode }
  ): Promise<UserDTO> {
    const { user } = await getUserAndProfile(userId);
    // Display currency preference only; historical transaction amounts & currencies are never altered.
    const profile = await UserProfileModel.findOneAndUpdate(
      { userId },
      { $set: { preferredCurrency: input.preferredCurrency } },
      { new: true, upsert: true }
    );
    return toUserDTO(user, profile);
  },

  async updatePreferences(
    userId: string,
    input: {
      theme?: ThemePreference;
      language?: LanguageCode;
      timezone?: string;
      dateFormat?: string;
      timeFormat?: '12h' | '24h';
      firstDayOfWeek?: FirstDayOfWeek;
      preferredCurrency?: CurrencyCode;
      defaultWalletId?: string | null;
    }
  ): Promise<UserDTO> {
    const { user } = await getUserAndProfile(userId);
    const updates: Record<string, unknown> = {};
    const unsets: Record<string, unknown> = {};

    if (input.theme !== undefined) updates.theme = input.theme;
    if (input.language !== undefined) updates.preferredLanguage = input.language;
    if (input.timezone !== undefined) updates.timezone = validateTimeZone(input.timezone);
    if (input.dateFormat !== undefined) updates.dateFormat = input.dateFormat;
    if (input.timeFormat !== undefined) updates.timeFormat = input.timeFormat;
    if (input.firstDayOfWeek !== undefined) updates.firstDayOfWeek = input.firstDayOfWeek;
    if (input.preferredCurrency !== undefined) updates.preferredCurrency = input.preferredCurrency;
    if (input.defaultWalletId !== undefined) {
      if (input.defaultWalletId === null) {
        unsets.defaultWalletId = 1;
      } else {
        if (!mongoose.isValidObjectId(input.defaultWalletId)) {
          throw new BadRequestError('Invalid default wallet ID');
        }
        const ownedWallet = await WalletModel.exists({
          _id: input.defaultWalletId,
          userId,
          isArchived: false,
        });
        if (!ownedWallet) {
          throw new NotFoundError('Wallet not found');
        }
        updates.defaultWalletId = new mongoose.Types.ObjectId(input.defaultWalletId);
      }
    }

    const updateDoc: Record<string, unknown> = {};
    if (Object.keys(updates).length) updateDoc.$set = updates;
    if (Object.keys(unsets).length) updateDoc.$unset = unsets;

    const profile =
      Object.keys(updateDoc).length > 0
        ? await UserProfileModel.findOneAndUpdate({ userId }, updateDoc, {
            new: true,
            upsert: true,
          })
        : await UserProfileModel.findOne({ userId });

    return toUserDTO(user, profile);
  },

  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    currentSessionId?: string,
    meta?: RequestMeta
  ): Promise<{ revokedOtherSessions: number }> {
    const { user } = await getUserAndProfile(userId, true);
    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      await SecurityEventModel.create({
        userId: user._id,
        email: user.normalizedEmail,
        eventType: 'suspicious_attempt',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { action: 'change_password_wrong_current' },
      });
      throw new UnauthorizedError('Current password is incorrect');
    }

    const newHash = await hashPassword(input.newPassword);
    user.passwordHash = newHash;
    await user.save();

    const revokeFilter: Record<string, unknown> = {
      userId: user._id,
      revokedAt: { $exists: false },
    };
    if (currentSessionId && mongoose.isValidObjectId(currentSessionId)) {
      revokeFilter._id = { $ne: new mongoose.Types.ObjectId(currentSessionId) };
    }
    const revokeRes = await SessionModel.updateMany(revokeFilter, {
      $set: { revokedAt: new Date() },
    });
    invalidateAuthCache(userId);

    await SecurityEventModel.create({
      userId: user._id,
      email: user.normalizedEmail,
      eventType: 'password_reset_completed',
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
      metadata: { action: 'password_changed' },
    });

    await notificationService
      .notifyUser({
        userId,
        type: 'security_alert',
        title: 'Password changed',
        message: 'Your HisabSetu password was changed and other sessions were signed out.',
        actionUrl: '/settings',
        priority: 'high',
      })
      .catch(() => undefined);

    return { revokedOtherSessions: revokeRes.modifiedCount ?? 0 };
  },

  async deactivateAccount(
    userId: string,
    input: { currentPassword: string; reason?: string },
    meta?: RequestMeta
  ): Promise<{ deactivated: boolean }> {
    const { user } = await getUserAndProfile(userId, true);
    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    user.accountStatus = 'suspended';
    await user.save();
    invalidateAuthCache(userId);
    await SessionModel.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } }
    );

    await Promise.all([
      SecurityEventModel.create({
        userId: user._id,
        email: user.normalizedEmail,
        eventType: 'session_revoked',
        ipAddress: meta?.ipAddress,
        userAgent: meta?.userAgent,
        metadata: { action: 'account_deactivated', reason: input.reason },
      }),
      AuditLogModel.create({
        userId: user._id,
        action: 'account_deactivated',
        resourceType: 'User',
        resourceId: user._id.toString(),
        ipAddress: meta?.ipAddress,
      }),
    ]);

    return { deactivated: true };
  },

  async deleteAccount(
    userId: string,
    input: { currentPassword: string },
    meta?: RequestMeta
  ): Promise<{ deleted: boolean }> {
    const { user } = await getUserAndProfile(userId, true);
    const valid = await verifyPassword(input.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Current password is incorrect');
    }

    // Prevent leaving active multi-member groups without an admin
    const adminMemberships = await GroupMemberModel.find({
      userId: user._id,
      role: 'admin',
      status: 'active',
    }).lean();

    for (const membership of adminMemberships) {
      const [otherAdmins, otherMembers] = await Promise.all([
        GroupMemberModel.countDocuments({
          groupId: membership.groupId,
          userId: { $ne: user._id },
          role: 'admin',
          status: 'active',
        }),
        GroupMemberModel.countDocuments({
          groupId: membership.groupId,
          userId: { $ne: user._id },
          status: 'active',
        }),
      ]);
      if (otherMembers > 0 && otherAdmins === 0) {
        throw new ConflictError(
          'You are the sole admin of an active group with other members. Assign another admin or leave/archive the group before deleting your account.'
        );
      }
    }

    // Clean up private files for exports, backups, and receipt scans
    const [exports, backups, scans] = await Promise.all([
      ExportJobModel.find({ userId: user._id, fileKey: { $exists: true } }).lean(),
      BackupModel.find({ userId: user._id, fileKey: { $exists: true } }).lean(),
      ReceiptScanModel.find({ userId: user._id, storageKey: { $exists: true } }).lean(),
    ]);

    await Promise.all([
      ...exports.map((e) => (e.fileKey ? storageService.deletePrivateFile(e.fileKey) : undefined)),
      ...backups.map((b) => (b.fileKey ? storageService.deletePrivateFile(b.fileKey) : undefined)),
      ...scans.map((s) =>
        s.storageKey ? storageService.deletePrivateFile(s.storageKey) : undefined
      ),
    ]);

    await runWithTransaction(async (session) => {
      const opts = { session: session ?? undefined };
      const deletedSlug = `deleted_${user._id.toString()}@deleted.hisabsetu.local`;

      // Anonymize User record while preserving ID integrity for shared group ledgers
      await UserModel.updateOne(
        { _id: user._id },
        {
          $set: {
            fullName: 'Deleted User',
            email: deletedSlug,
            normalizedEmail: deletedSlug,
            isEmailVerified: false,
            accountStatus: 'deleted',
            deletedAt: new Date(),
          },
        },
        opts
      );

      await SessionModel.updateMany(
        { userId: user._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        opts
      );
      invalidateAuthCache(userId);

      await Promise.all([
        UserProfileModel.deleteOne({ userId: user._id }, opts),
        DeviceTokenModel.deleteMany({ userId: user._id }, opts),
        ReminderModel.deleteMany({ userId: user._id }, opts),
        NotificationModel.deleteMany({ userId: user._id }, opts),
        EmailOtpModel.deleteMany({ userId: user._id }, opts),
        PasswordResetTokenModel.deleteMany({ userId: user._id }, opts),
        ExportJobModel.deleteMany({ userId: user._id }, opts),
        BackupModel.deleteMany({ userId: user._id }, opts),
        WalletModel.deleteMany({ userId: user._id }, opts),
        WalletTransferModel.deleteMany({ userId: user._id }, opts),
        ExpenseModel.deleteMany({ userId: user._id }, opts),
        ExpenseCategoryModel.deleteMany({ userId: user._id, isDefault: false }, opts),
        AuditLogModel.create(
          [
            {
              userId: user._id,
              action: 'account_deleted',
              resourceType: 'User',
              resourceId: user._id.toString(),
              ipAddress: meta?.ipAddress,
            },
          ],
          opts
        ),
      ]);
    });

    return { deleted: true };
  },
};
