import { z } from 'zod';
import { OCR_LANGUAGES, PAYMENT_METHODS, SUPPORTED_CURRENCIES } from '@hisabsetu/constants';

const currencyEnum = z.enum(
  Object.keys(SUPPORTED_CURRENCIES) as [
    keyof typeof SUPPORTED_CURRENCIES,
    ...(keyof typeof SUPPORTED_CURRENCIES)[],
  ]
);

export const processReceiptSchema = z.object({
  language: z.enum(OCR_LANGUAGES).default('eng'),
});

export const reviewReceiptSchema = z.object({
  merchantName: z.string().trim().max(120).optional(),
  totalAmountMinor: z.number().int().positive().optional(),
  date: z.string().optional(),
  taxAmountMinor: z.number().int().min(0).optional(),
  invoiceNumber: z.string().trim().max(80).optional(),
  suggestedCategory: z.string().trim().max(60).optional(),
  paymentMethod: z.enum(PAYMENT_METHODS).optional(),
  notes: z.string().trim().max(500).optional(),
});

export const confirmReceiptSchema = z.object({
  walletId: z.string().min(1, 'Wallet is required'),
  title: z.string().trim().min(1, 'Title is required').max(120),
  amountMinor: z.number().int().positive('Amount must be greater than zero'),
  category: z.string().trim().min(1, 'Category is required').max(60),
  transactionDate: z.string().min(1, 'Date is required'),
  paymentMethod: z.enum(PAYMENT_METHODS).default('cash'),
  currency: currencyEnum.optional(),
  description: z.string().trim().max(500).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().max(100).optional(),
});
