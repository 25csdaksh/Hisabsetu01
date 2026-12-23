import { describe, expect, it } from 'vitest';
import {
  createExpenseSchema,
  createGroupExpenseSchema,
  createWalletSchema,
  createWalletTransferSchema,
  loginSchema,
  registerSchema,
} from '../src/index.js';

describe('Shared Zod validation schemas', () => {
  it('validates user registration and strong password rules', () => {
    const valid = registerSchema.safeParse({
      fullName: 'Aarav Patel',
      email: 'Aarav@Example.com',
      password: 'StrongPass@2026',
      preferredCurrency: 'INR',
    });
    expect(valid.success).toBe(true);
    if (valid.success) {
      expect(valid.data.email).toBe('aarav@example.com');
    }

    const weak = registerSchema.safeParse({
      fullName: 'Aarav Patel',
      email: 'aarav@example.com',
      password: 'weak',
    });
    expect(weak.success).toBe(false);
  });

  it('validates login, wallet, transfer, expense, and group expense schemas', () => {
    expect(loginSchema.safeParse({ email: 'a@b.com', password: 'secret' }).success).toBe(true);

    expect(
      createWalletSchema.safeParse({
        name: 'Cash Wallet',
        type: 'cash',
        openingBalanceMinor: 200000,
        currency: 'INR',
      }).success
    ).toBe(true);

    expect(
      createWalletTransferSchema.safeParse({
        fromWalletId: 'w1',
        toWalletId: 'w2',
        amountMinor: 50000,
      }).success
    ).toBe(true);

    expect(
      createExpenseSchema.safeParse({
        walletId: 'w1',
        title: 'Lunch',
        amountMinor: 25000,
        category: 'Food & Dining',
        transactionDate: '2026-12-24',
        paymentMethod: 'upi',
      }).success
    ).toBe(true);

    expect(
      createGroupExpenseSchema.safeParse({
        title: 'Dinner',
        totalAmountMinor: 30000,
        paidByUserId: 'u1',
        expenseDate: '2026-12-24',
        splitMethod: 'equal',
        participants: [{ userId: 'u1' }, { userId: 'u2' }],
      }).success
    ).toBe(true);
  });
});
