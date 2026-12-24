import { z } from 'zod';
import { PAYMENT_METHODS } from '@hisabsetu/constants';

export const DATE_PRESETS = [
  'today',
  'yesterday',
  'this_week',
  'last_week',
  'this_month',
  'last_month',
  'last_3_months',
  'this_year',
  'last_year',
  'custom',
] as const;

export type DatePreset = (typeof DATE_PRESETS)[number];

export const TREND_GRANULARITIES = ['daily', 'weekly', 'monthly', 'yearly'] as const;
export type TrendGranularity = (typeof TREND_GRANULARITIES)[number];

export const dashboardQuerySchema = z
  .object({
    preset: z.enum(DATE_PRESETS).default('this_month'),
    granularity: z.enum(TREND_GRANULARITIES).default('daily'),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(10),
  })
  .refine(
    (q) => {
      if (q.startDate && q.endDate) {
        return new Date(q.startDate).getTime() <= new Date(q.endDate).getTime();
      }
      return true;
    },
    { message: 'startDate must be before or equal to endDate', path: ['startDate'] }
  );

export const reportQuerySchema = z
  .object({
    reportType: z.enum(['daily', 'weekly', 'monthly', 'yearly', 'custom']).default('monthly'),
    preset: z.enum(DATE_PRESETS).optional(),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    category: z.string().trim().max(60).optional(),
    walletId: z.string().trim().optional(),
    paymentMethod: z.enum(PAYMENT_METHODS).optional(),
    minAmountMinor: z.coerce.number().int().min(0).optional(),
    maxAmountMinor: z.coerce.number().int().min(0).optional(),
    search: z.string().trim().max(100).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  })
  .refine(
    (q) => {
      if (q.startDate && q.endDate) {
        return new Date(q.startDate).getTime() <= new Date(q.endDate).getTime();
      }
      return true;
    },
    { message: 'startDate must be before or equal to endDate', path: ['startDate'] }
  )
  .refine(
    (q) => {
      if (q.minAmountMinor !== undefined && q.maxAmountMinor !== undefined) {
        return q.minAmountMinor <= q.maxAmountMinor;
      }
      return true;
    },
    { message: 'minAmountMinor cannot exceed maxAmountMinor', path: ['minAmountMinor'] }
  );

export const walletAnalyticsQuerySchema = z
  .object({
    walletIds: z.string().trim().optional(),
    preset: z.enum(DATE_PRESETS).default('this_month'),
    granularity: z.enum(TREND_GRANULARITIES).default('daily'),
    startDate: z.string().optional(),
    endDate: z.string().optional(),
    currency: z.string().trim().max(10).optional(),
  })
  .refine(
    (q) => {
      if (q.startDate && q.endDate) {
        return new Date(q.startDate).getTime() <= new Date(q.endDate).getTime();
      }
      return true;
    },
    { message: 'startDate must be before or equal to endDate', path: ['startDate'] }
  );
