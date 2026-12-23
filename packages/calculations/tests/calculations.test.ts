import { describe, expect, it } from 'vitest';
import {
  calculateExpenseCreateDelta,
  calculateExpenseDeleteDelta,
  calculateExpenseEditDeltas,
  calculateGroupMemberBalances,
  calculateGroupSplits,
  calculateSuggestedSettlements,
  calculateTransferDeltas,
  fromMinorUnits,
  toMinorUnits,
} from '../src/index.js';

describe('Currency minor-unit arithmetic', () => {
  it('converts major to minor units without floating-point drift', () => {
    expect(toMinorUnits(19.99, 'INR')).toBe(1999);
    expect(toMinorUnits(0.1 + 0.2, 'INR')).toBe(30);
    expect(fromMinorUnits(1999, 'INR')).toBe(19.99);
  });
});

describe('Wallet & expense delta calculations', () => {
  it('computes create, delete, and edit deltas accurately', () => {
    expect(calculateExpenseCreateDelta(5000)).toBe(-5000);
    expect(calculateExpenseDeleteDelta(5000)).toBe(5000);

    expect(
      calculateExpenseEditDeltas({
        oldWalletId: 'w1',
        newWalletId: 'w1',
        oldAmountMinor: 5000,
        newAmountMinor: 3500,
      })
    ).toEqual([{ walletId: 'w1', deltaMinor: 1500 }]);

    expect(
      calculateExpenseEditDeltas({
        oldWalletId: 'w1',
        newWalletId: 'w2',
        oldAmountMinor: 5000,
        newAmountMinor: 3500,
      })
    ).toEqual([
      { walletId: 'w1', deltaMinor: 5000 },
      { walletId: 'w2', deltaMinor: -3500 },
    ]);
  });

  it('validates and computes wallet transfer deltas', () => {
    expect(
      calculateTransferDeltas({
        fromWalletId: 'bank',
        toWalletId: 'cash',
        fromWalletBalanceMinor: 500000,
        amountMinor: 50000,
      })
    ).toEqual({ fromDeltaMinor: -50000, toDeltaMinor: 50000 });

    expect(() =>
      calculateTransferDeltas({
        fromWalletId: 'bank',
        toWalletId: 'cash',
        fromWalletBalanceMinor: 10000,
        amountMinor: 50000,
      })
    ).toThrow('Insufficient balance');
  });
});

describe('Group split & settlement calculations', () => {
  it('splits equally with deterministic remainder distribution', () => {
    const splits = calculateGroupSplits(10000, 'equal', [
      { userId: 'a' },
      { userId: 'b' },
      { userId: 'c' },
    ]);
    expect(splits.map((s) => s.shareMinor)).toEqual([3334, 3333, 3333]);
    expect(splits.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(10000);
  });

  it('splits by exact, percentage, and shares accurately', () => {
    const exact = calculateGroupSplits(30000, 'exact', [
      { userId: 'a', exactMinor: 10000 },
      { userId: 'b', exactMinor: 20000 },
    ]);
    expect(exact.map((s) => s.shareMinor)).toEqual([10000, 20000]);

    const pct = calculateGroupSplits(10000, 'percentage', [
      { userId: 'a', percentage: 33.33 },
      { userId: 'b', percentage: 33.33 },
      { userId: 'c', percentage: 33.34 },
    ]);
    expect(pct.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(10000);

    const shares = calculateGroupSplits(10000, 'shares', [
      { userId: 'a', shares: 1 },
      { userId: 'b', shares: 2 },
      { userId: 'c', shares: 1 },
    ]);
    expect(shares.map((s) => s.shareMinor)).toEqual([2500, 5000, 2500]);
  });

  it('computes net balances and suggested settlements matching prompt example', () => {
    // Prompt example: Total 300 (30000 paise). A paid 200, B paid 100, C paid 0. Share 100 each.
    const balances = calculateGroupMemberBalances({
      members: [
        { userId: 'a', fullName: 'A' },
        { userId: 'b', fullName: 'B' },
        { userId: 'c', fullName: 'C' },
      ],
      expenses: [
        {
          paidByUserId: 'a',
          totalAmountMinor: 20000,
          splits: [
            { userId: 'a', shareMinor: 6667 },
            { userId: 'b', shareMinor: 6667 },
            { userId: 'c', shareMinor: 6666 },
          ],
        },
        {
          paidByUserId: 'b',
          totalAmountMinor: 10000,
          splits: [
            { userId: 'a', shareMinor: 3333 },
            { userId: 'b', shareMinor: 3333 },
            { userId: 'c', shareMinor: 3334 },
          ],
        },
      ],
      settlements: [],
    });

    expect(balances.find((b) => b.userId === 'a')?.netBalanceMinor).toBe(10000);
    expect(balances.find((b) => b.userId === 'b')?.netBalanceMinor).toBe(0);
    expect(balances.find((b) => b.userId === 'c')?.netBalanceMinor).toBe(-10000);

    const suggestions = calculateSuggestedSettlements(balances);
    expect(suggestions).toEqual([
      {
        fromUserId: 'c',
        fromUserName: 'C',
        toUserId: 'a',
        toUserName: 'A',
        amountMinor: 10000,
      },
    ]);
  });
});
