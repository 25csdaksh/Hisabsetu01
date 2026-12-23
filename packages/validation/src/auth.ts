import { z } from 'zod';
import {
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
} from '@hisabsetu/constants';

const WEAK_PASSWORDS = new Set([
  'password123',
  'password@123',
  'admin@123',
  'qwerty@123',
  '12345678',
  'welcome@123',
]);

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
  .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
  .regex(/[0-9]/, 'Password must contain at least one number')
  .regex(/[^A-Za-z0-9]/, 'Password must contain at least one special character')
  .refine((val) => !WEAK_PASSWORDS.has(val.toLowerCase()), {
    message: 'Please choose a less common password',
  });

const currencyEnum = z.enum(
  Object.keys(SUPPORTED_CURRENCIES) as [
    keyof typeof SUPPORTED_CURRENCIES,
    ...(keyof typeof SUPPORTED_CURRENCIES)[],
  ]
);

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
    email: z.string().trim().email('Valid email is required').toLowerCase(),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm password is required').optional(),
    phoneNumber: z.string().trim().max(20).optional(),
    preferredCurrency: currencyEnum.default('INR'),
  })
  .refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const verifyEmailSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit code'),
});

export const resendOtpSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
  password: z.string().min(1, 'Password is required'),
  rememberDevice: z.boolean().optional().default(true),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(10, 'Reset token is required'),
    password: passwordSchema,
    confirmPassword: z.string().min(1, 'Confirm password is required').optional(),
  })
  .refine((data) => !data.confirmPassword || data.password === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: passwordSchema,
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phoneNumber: z.string().trim().max(20).optional().nullable(),
  avatarUrl: z.string().url().optional().nullable(),
  preferredCurrency: currencyEnum.optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  theme: z.enum(THEME_PREFERENCES).optional(),
});
