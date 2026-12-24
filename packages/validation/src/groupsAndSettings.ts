import { z } from 'zod';
import {
  ACTIVE_SPLIT_METHODS,
  GROUP_CATEGORIES,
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
  imageUrl: z.string().url().optional(),
  category: z.enum(GROUP_CATEGORIES).default('friends'),
  currency: currencyEnum.default('INR'),
  memberEmails: z.array(z.string().trim().email().toLowerCase()).max(30).optional(),
});

export const updateGroupSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(300).optional().nullable(),
  category: z.enum(GROUP_CATEGORIES).optional(),
  imageUrl: z.string().url().optional().nullable(),
});

export const updateMemberRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

export const inviteGroupMemberSchema = z.object({
  email: z.string().trim().email('Valid email is required').toLowerCase(),
});

export const createGroupExpenseSchema = z
  .object({
    title: z.string().trim().min(1, 'Expense title is required').max(120),
    totalAmountMinor: z.number().int().positive('Total amount must be positive'),
    paidByUserId: z.string().min(1).optional(),
    payers: z
      .array(
        z.object({
          userId: z.string().min(1),
          paidMinor: z.number().int().positive('Payer amount must be positive'),
        })
      )
      .min(1, 'At least one payer is required')
      .optional(),
    category: z.string().trim().min(1).max(60).default('Other'),
    description: z.string().trim().max(400).optional(),
    notes: z.string().trim().max(400).optional(),
    expenseDate: z.string().min(1, 'Expense date is required'),
    splitMethod: z.enum(ACTIVE_SPLIT_METHODS),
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
  })
  .refine((data) => Boolean(data.paidByUserId || (data.payers && data.payers.length > 0)), {
    message: 'At least one payer is required',
    path: ['payers'],
  });

export const updateGroupExpenseSchema = z.object({
  title: z.string().trim().min(1, 'Expense title is required').max(120).optional(),
  totalAmountMinor: z.number().int().positive('Total amount must be positive').optional(),
  paidByUserId: z.string().min(1).optional(),
  payers: z
    .array(
      z.object({
        userId: z.string().min(1),
        paidMinor: z.number().int().positive('Payer amount must be positive'),
      })
    )
    .min(1, 'At least one payer is required')
    .optional(),
  category: z.string().trim().min(1).max(60).optional(),
  description: z.string().trim().max(400).optional(),
  notes: z.string().trim().max(400).optional(),
  expenseDate: z.string().min(1).optional(),
  splitMethod: z.enum(ACTIVE_SPLIT_METHODS).optional(),
  participants: z
    .array(
      z.object({
        userId: z.string().min(1),
        exactMinor: z.number().int().min(0).optional(),
        percentage: z.number().min(0).max(100).optional(),
        shares: z.number().positive().optional(),
      })
    )
    .min(1, 'At least one participant is required')
    .optional(),
});

export const groupExpenseQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  category: z.string().trim().max(60).optional(),
  paidBy: z.string().trim().optional(),
  member: z.string().trim().optional(),
  splitMethod: z.enum(SPLIT_METHODS).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  minAmountMinor: z.coerce.number().int().min(0).optional(),
  maxAmountMinor: z.coerce.number().int().min(0).optional(),
  search: z.string().trim().max(100).optional(),
  sortBy: z.enum(['expenseDate', 'totalAmountMinor', 'createdAt']).default('expenseDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const createSettlementSchema = z.object({
  fromUserId: z.string().min(1),
  toUserId: z.string().min(1),
  amountMinor: z.number().int().positive('Settlement amount must be positive'),
  notes: z.string().trim().max(300).optional(),
  settledAt: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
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
