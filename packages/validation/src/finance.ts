import { z } from 'zod';
import {
  PAYMENT_METHODS,
  SUPPORTED_CURRENCIES,
  WALLET_TYPES,
} from '@hisabsetu/constants';

const currencyEnum = z.enum(
  Object.keys(SUPPORTED_CURRENCIES) as [
    keyof typeof SUPPORTED_CURRENCIES,
    ...(keyof typeof SUPPORTED_CURRENCIES)[],
  ]
);

export const createWalletSchema = z.object({
  name: z.string().trim().min(1, 'Wallet name is required').max(60),
  type: z.enum(WALLET_TYPES),
  openingBalanceMinor: z.number().int().min(0, 'Opening balance cannot be negative'),
  currency: currencyEnum.default('INR'),
  description: z.string().trim().max(250).optional(),
  icon: z.string().trim().max(50).optional(),
  color: z.string().trim().max(20).optional(),
  isDefault: z.boolean().optional(),
});

export const updateWalletSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  type: z.enum(WALLET_TYPES).optional(),
  description: z.string().trim().max(250).optional().nullable(),
  icon: z.string().trim().max(50).optional(),
  color: z.string().trim().max(20).optional(),
  isDefault: z.boolean().optional(),
  isActive: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const createWalletTransferSchema = z.object({
  fromWalletId: z.string().min(1, 'Source wallet is required'),
  toWalletId: z.string().min(1, 'Destination wallet is required'),
  amountMinor: z.number().int().positive('Transfer amount must be greater than zero'),
  notes: z.string().trim().max(300).optional(),
  transferDate: z.string().datetime().optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const createExpenseSchema = z.object({
  walletId: z.string().min(1, 'Wallet is required'),
  title: z.string().trim().min(1, 'Expense title is required').max(120),
  amountMinor: z.number().int().positive('Amount must be greater than zero'),
  category: z.string().trim().min(1, 'Category is required').max(60),
  subcategory: z.string().trim().max(60).optional(),
  transactionDate: z.string().min(1, 'Date is required'),
  transactionTime: z.string().trim().max(10).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).default('cash'),
  description: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  tags: z.array(z.string().trim().max(30)).max(15).default([]),
  location: z.string().trim().max(150).optional(),
  attachmentIds: z.array(z.string()).max(10).default([]),
  receiptId: z.string().optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
});

export const updateExpenseSchema = createExpenseSchema.partial();

export const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required').max(50),
  icon: z.string().trim().max(40).default('circle-dot'),
  color: z.string().trim().max(20).default('#065F46'),
});

export const expenseQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  walletId: z.string().trim().optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  sortBy: z.enum(['transactionDate', 'amountMinor', 'createdAt']).default('transactionDate'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});
