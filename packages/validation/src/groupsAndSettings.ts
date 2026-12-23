import { z } from 'zod';
import {
  EXPORT_FORMATS,
  SPLIT_METHODS,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
} from '@hisabsetu/constants';

const currencyEnum = z.enum(
  Object.keys(SUPPORTED_CURRENCIES) as [
    keyof typeof SUPPORTED_CURRENCIES,
    ...(keyof typeof SUPPORTED_CURRENCIES)[],
  ]
);

export const createGroupSchema = z.object({
  name: z.string().trim().min(2, 'Group name is required').max(80),
  description: z.string().trim().max(300).optional(),
  currency: currencyEnum.default('INR'),
  memberEmails: z.array(z.string().trim().email().toLowerCase()).max(30).optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional().nullable(),
});

export const inviteGroupMemberSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const createGroupExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(120),
  totalAmountMinor: z.number().int().positive('Total amount must be positive'),
  paidByUserId: z.string().min(1, 'Payer is required'),
  category: z.string().trim().min(1).max(60).default('Other'),
  description: z.string().trim().max(400).optional(),
  expenseDate: z.string().min(1, 'Expense date is required'),
  splitMethod: z.enum(SPLIT_METHODS),
  participants: z
    .array(
      z.object({
        userId: z.string().min(1),
        exactMinor: z.number().int().min(0).optional(),
        percentage: z.number().min(0).max(100).optional(),
        shares: z.number().positive().optional(),
      })
    )
    .min(1, 'At least one participant is required'),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const createSettlementSchema = z.object({
  fromUserId: z.string().min(1),
  toUserId: z.string().min(1),
  amountMinor: z.number().int().positive('Settlement amount must be positive'),
  notes: z.string().trim().max(300).optional(),
  settledAt: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const createExportSchema = z.object({
  format: z.enum(EXPORT_FORMATS),
  type: z.enum(['expenses', 'wallets', 'wallet_transactions', 'groups', 'report']).default('expenses'),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  category: z.string().optional(),
  walletId: z.string().optional(),
  groupId: z.string().optional(),
  paymentMethod: z.string().optional(),
});

export const updateSettingsSchema = z.object({
  preferredCurrency: currencyEnum.optional(),
  language: z.enum(SUPPORTED_LANGUAGES).optional(),
  theme: z.enum(THEME_PREFERENCES).optional(),
  dateFormat: z.enum(['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD']).optional(),
  timeFormat: z.enum(['12h', '24h']).optional(),
  defaultWalletId: z.string().optional().nullable(),
  notificationPreferences: z
    .object({
      expenseAlerts: z.boolean().optional(),
      groupAlerts: z.boolean().optional(),
      settlementAlerts: z.boolean().optional(),
      securityAlerts: z.boolean().optional(),
      pushEnabled: z.boolean().optional(),
    })
    .optional(),
});
