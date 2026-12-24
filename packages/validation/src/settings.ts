import { z } from 'zod';
import {
  DATE_FORMATS,
  FIRST_DAY_OF_WEEK,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
  TIME_FORMATS,
} from '@hisabsetu/constants';

const currencyEnum = z.enum(
  Object.keys(SUPPORTED_CURRENCIES) as [
    keyof typeof SUPPORTED_CURRENCIES,
    ...(keyof typeof SUPPORTED_CURRENCIES)[],
  ]
);

export const updateProfileSettingsSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100).optional(),
  phoneNumber: z.string().trim().max(20).optional().nullable(),
  avatarUrl: z.string().trim().max(500).optional().nullable(),
  upiId: z
    .string()
    .trim()
    .refine(
      (val) => val === '' || /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(val),
      'Invalid UPI ID format (example: name@upi)'
    )
    .optional()
    .nullable(),
  upiDisplayName: z.string().trim().max(80).optional().nullable(),
});

export const requestEmailChangeSchema = z.object({
  newEmail: z.string().trim().email('Valid email address is required'),
  currentPassword: z.string().min(1, 'Current password is required'),
});

export const verifyEmailChangeSchema = z.object({
  newEmail: z.string().trim().email('Valid email address is required'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

export const updateAppearanceSchema = z.object({
  theme: z.enum(THEME_PREFERENCES),
});

export const updateLocaleSchema = z.object({
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  dateFormat: z.enum(DATE_FORMATS).optional(),
  timeFormat: z.enum(TIME_FORMATS).optional(),
  firstDayOfWeek: z.enum(FIRST_DAY_OF_WEEK).optional(),
});

export const updateCurrencySchema = z.object({
  preferredCurrency: currencyEnum,
});

export const updatePreferencesSchema = z.object({
  theme: z.enum(THEME_PREFERENCES).optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  timezone: z.string().trim().min(1).max(60).optional(),
  dateFormat: z.enum(DATE_FORMATS).optional(),
  timeFormat: z.enum(TIME_FORMATS).optional(),
  firstDayOfWeek: z.enum(FIRST_DAY_OF_WEEK).optional(),
  preferredCurrency: currencyEnum.optional(),
  defaultWalletId: z.string().trim().optional().nullable(),
});

export const deactivateAccountSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  confirmDeactivate: z.literal(true, {
    errorMap: () => ({ message: 'Explicit confirmation is required to deactivate account' }),
  }),
  reason: z.string().trim().max(300).optional(),
});

export const deleteAccountSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  confirmPhrase: z.literal('DELETE MY ACCOUNT', {
    errorMap: () => ({ message: 'Type DELETE MY ACCOUNT to confirm permanent deletion' }),
  }),
});
