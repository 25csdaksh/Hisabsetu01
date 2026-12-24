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

  it('enforces net-zero invariant across partial and full settlements and rejects invalid splits', () => {
    expect(() => calculateGroupSplits(0, 'equal', [{ userId: 'a' }])).toThrow();
    expect(() => calculateGroupSplits(1000, 'equal', [])).toThrow();
    expect(() =>
      calculateGroupSplits(1000, 'equal', [{ userId: 'a' }, { userId: 'a' }])
    ).toThrow('Duplicate participant');
    expect(() =>
      calculateGroupSplits(100000, 'exact', [
        { userId: 'a', exactMinor: 40000 },
        { userId: 'b', exactMinor: 50000 },
      ])
    ).toThrow('does not match total amount');
    expect(() =>
      calculateGroupSplits(100000, 'percentage', [
        { userId: 'a', percentage: 60 },
        { userId: 'b', percentage: 30 },
      ])
    ).toThrow('Percentages must sum to 100');
    expect(() =>
      calculateGroupSplits(100000, 'shares', [
        { userId: 'a', shares: 0 },
        { userId: 'b', shares: 2 },
      ])
    ).toThrow();

    // ₹1,000 (100000 paise) / 3 -> 33334, 33333, 33333
    const eq = calculateGroupSplits(100000, 'equal', [
      { userId: 'a' },
      { userId: 'b' },
      { userId: 'c' },
    ]);
    expect(eq.map((s) => s.shareMinor)).toEqual([33334, 33333, 33333]);

    // Partial settlement reduces net balance accurately and preserves net-zero sum
    const partialBalances = calculateGroupMemberBalances({
      members: [
        { userId: 'daksh', fullName: 'Daksh' },
        { userId: 'rahul', fullName: 'Rahul' },
        { userId: 'meet', fullName: 'Meet' },
      ],
      expenses: [
        {
          paidByUserId: 'daksh',
          totalAmountMinor: 90000,
          splits: [
            { userId: 'daksh', shareMinor: 30000 },
            { userId: 'rahul', shareMinor: 30000 },
            { userId: 'meet', shareMinor: 30000 },
          ],
        },
      ],
      settlements: [{ fromUserId: 'rahul', toUserId: 'daksh', amountMinor: 20000 }],
    });

    expect(partialBalances.find((b) => b.userId === 'daksh')?.netBalanceMinor).toBe(40000);
    expect(partialBalances.find((b) => b.userId === 'rahul')?.netBalanceMinor).toBe(-10000);
    expect(partialBalances.find((b) => b.userId === 'meet')?.netBalanceMinor).toBe(-30000);
    expect(partialBalances.reduce((acc, b) => acc + b.netBalanceMinor, 0)).toBe(0);
  });

  it('handles 10-member group dinner: 7 participants, 3 payers (₹1k, ₹2k, ₹5k incl. non-participant payer)', () => {
    const members = Array.from({ length: 10 }, (_, idx) => ({
      userId: `m${idx + 1}`,
      fullName: `Member ${idx + 1}`,
    }));
    // Participants: m1..m7 (m8, m9, m10 did NOT participate)
    const splits = calculateGroupSplits(
      800000,
      'equal',
      ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7'].map((userId) => ({ userId }))
    );
    expect(splits.reduce((acc, s) => acc + s.shareMinor, 0)).toBe(800000);
    expect(splits).toHaveLength(7);

    // Payers: m1 (₹1,000), m2 (₹2,000), m8 non-participant (₹5,000)
    const balances = calculateGroupMemberBalances({
      members,
      expenses: [
        {
          paidByUserId: 'm8',
          payers: [
            { userId: 'm1', amountMinor: 100000 },
            { userId: 'm2', amountMinor: 200000 },
            { userId: 'm8', amountMinor: 500000 },
          ],
          totalAmountMinor: 800000,
          splits,
        },
      ],
      settlements: [],
    });

    // Zero-sum invariant
    expect(balances.reduce((acc, b) => acc + b.netBalanceMinor, 0)).toBe(0);

    // m1 paid 100000, share 114286 -> owes 14286
    expect(balances.find((b) => b.userId === 'm1')?.totalPaidMinor).toBe(100000);
    expect(balances.find((b) => b.userId === 'm1')?.totalShareMinor).toBe(114286);
    expect(balances.find((b) => b.userId === 'm1')?.netBalanceMinor).toBe(-14286);

    // m2 paid 200000, share 114286 -> gets 85714
    expect(balances.find((b) => b.userId === 'm2')?.totalPaidMinor).toBe(200000);
    expect(balances.find((b) => b.userId === 'm2')?.totalShareMinor).toBe(114286);
    expect(balances.find((b) => b.userId === 'm2')?.netBalanceMinor).toBe(85714);

    // m8 (non-participant payer) paid 500000, share 0 -> gets 500000
    expect(balances.find((b) => b.userId === 'm8')?.totalPaidMinor).toBe(500000);
    expect(balances.find((b) => b.userId === 'm8')?.totalShareMinor).toBe(0);
    expect(balances.find((b) => b.userId === 'm8')?.netBalanceMinor).toBe(500000);

    // m9 and m10 (unselected non-payers) have zero share and zero balance
    expect(balances.find((b) => b.userId === 'm9')?.totalShareMinor).toBe(0);
    expect(balances.find((b) => b.userId === 'm9')?.netBalanceMinor).toBe(0);
    expect(balances.find((b) => b.userId === 'm10')?.totalShareMinor).toBe(0);
    expect(balances.find((b) => b.userId === 'm10')?.netBalanceMinor).toBe(0);

    // Suggested settlements clear every balance cleanly
    const suggestions = calculateSuggestedSettlements(balances);
    const settledTotal = suggestions.reduce((acc, s) => acc + s.amountMinor, 0);
    expect(settledTotal).toBe(85714 + 500000);
  });
});
