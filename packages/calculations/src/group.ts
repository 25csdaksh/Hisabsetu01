import type { SplitMethod } from '@hisabsetu/constants';
import type {
  GroupMemberBalanceDTO,
  GroupSplitShareDTO,
  SuggestedSettlementDTO,
} from '@hisabsetu/shared';

export interface SplitParticipantInput {
  userId: string;
  exactMinor?: number;
  percentage?: number;
  shares?: number;
}

/**
 * Splits totalAmountMinor across participants according to splitMethod.
 * Guarantees that the sum of returned shareMinor values equals totalAmountMinor exactly.
 */
export function calculateGroupSplits(
  totalAmountMinor: number,
  splitMethod: SplitMethod,
  participants: SplitParticipantInput[]
): GroupSplitShareDTO[] {
  if (!Number.isInteger(totalAmountMinor) || totalAmountMinor <= 0) {
    throw new Error('Total amount must be a positive integer in minor units');
  }
  if (participants.length === 0) {
    throw new Error('At least one participant is required');
  }

  const seen = new Set<string>();
  for (const p of participants) {
    if (seen.has(p.userId)) {
      throw new Error(`Duplicate participant: ${p.userId}`);
    }
    seen.add(p.userId);
  }

  switch (splitMethod) {
    case 'equal': {
      const n = participants.length;
      const base = Math.floor(totalAmountMinor / n);
      const remainder = totalAmountMinor % n;
      return participants.map((p, idx) => ({
        userId: p.userId,
        shareMinor: base + (idx < remainder ? 1 : 0),
      }));
    }

    case 'exact': {
      let sum = 0;
      const result = participants.map((p) => {
        const share = p.exactMinor ?? -1;
        if (!Number.isInteger(share) || share < 0) {
          throw new Error(`Invalid exact amount for user ${p.userId}`);
        }
        sum += share;
        return { userId: p.userId, shareMinor: share };
      });
      if (sum !== totalAmountMinor) {
        throw new Error(
          `Exact split sum (${sum}) does not match total amount (${totalAmountMinor})`
        );
      }
      return result;
    }

    case 'percentage': {
      const totalPct = participants.reduce((acc, p) => acc + (p.percentage ?? 0), 0);
      if (Math.abs(totalPct - 100) > 0.01) {
        throw new Error(`Percentages must sum to 100, got ${totalPct}`);
      }
      const raw = participants.map((p) => {
        const pct = p.percentage ?? 0;
        if (pct < 0) throw new Error('Percentage cannot be negative');
        const exact = (totalAmountMinor * pct) / 100;
        const floored = Math.floor(exact);
        return { userId: p.userId, percentage: pct, floored, frac: exact - floored };
      });
      let remaining = totalAmountMinor - raw.reduce((acc, r) => acc + r.floored, 0);
      const sortedByFrac = [...raw].sort((a, b) => b.frac - a.frac);
      const bonusSet = new Set<string>();
      for (let i = 0; i < sortedByFrac.length && remaining > 0; i++) {
        bonusSet.add(sortedByFrac[i].userId);
        remaining--;
      }
      return raw.map((r) => ({
        userId: r.userId,
        percentage: r.percentage,
        shareMinor: r.floored + (bonusSet.has(r.userId) ? 1 : 0),
      }));
    }

    case 'shares': {
      const totalShares = participants.reduce((acc, p) => acc + (p.shares ?? 0), 0);
      if (totalShares <= 0) {
        throw new Error('Total shares must be greater than zero');
      }
      const raw = participants.map((p) => {
        const shares = p.shares ?? 0;
        if (shares <= 0) throw new Error('Shares must be positive for every participant');
        const exact = (totalAmountMinor * shares) / totalShares;
        const floored = Math.floor(exact);
        return { userId: p.userId, shares, floored, frac: exact - floored };
      });
      let remaining = totalAmountMinor - raw.reduce((acc, r) => acc + r.floored, 0);
      const sortedByFrac = [...raw].sort((a, b) => b.frac - a.frac);
      const bonusSet = new Set<string>();
      for (let i = 0; i < sortedByFrac.length && remaining > 0; i++) {
        bonusSet.add(sortedByFrac[i].userId);
        remaining--;
      }
      return raw.map((r) => ({
        userId: r.userId,
        shares: r.shares,
        shareMinor: r.floored + (bonusSet.has(r.userId) ? 1 : 0),
      }));
    }
  }
}

export interface GroupBalanceInputExpense {
  paidByUserId: string;
  payers?: Array<{ userId: string; amountMinor: number }>;
  totalAmountMinor: number;
  splits: Array<{ userId: string; shareMinor: number }>;
}

export interface GroupBalanceInputSettlement {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
}

/**
 * Computes each member's total paid, total share, settlements paid/received, and net balance.
 * Positive netBalanceMinor means the member is owed money.
 * Negative netBalanceMinor means the member owes money.
 * Invariant: sum of all netBalanceMinor === 0.
 */
export function calculateGroupMemberBalances(params: {
  members: Array<{ userId: string; fullName: string }>;
  expenses: GroupBalanceInputExpense[];
  settlements: GroupBalanceInputSettlement[];
}): GroupMemberBalanceDTO[] {
  const map = new Map<string, GroupMemberBalanceDTO>();
  for (const m of params.members) {
    map.set(m.userId, {
      userId: m.userId,
      fullName: m.fullName,
      totalPaidMinor: 0,
      totalShareMinor: 0,
      settledPaidMinor: 0,
      settledReceivedMinor: 0,
      netBalanceMinor: 0,
      amountOwedMinor: 0,
      amountToReceiveMinor: 0,
    });
  }

  for (const exp of params.expenses) {
    if (exp.payers && exp.payers.length > 0) {
      for (const p of exp.payers) {
        const payer = map.get(p.userId);
        if (payer) {
          payer.totalPaidMinor += p.amountMinor;
          payer.netBalanceMinor += p.amountMinor;
        }
      }
    } else {
      const payer = map.get(exp.paidByUserId);
      if (payer) {
        payer.totalPaidMinor += exp.totalAmountMinor;
        payer.netBalanceMinor += exp.totalAmountMinor;
      }
    }
    for (const s of exp.splits) {
      const member = map.get(s.userId);
      if (member) {
        member.totalShareMinor += s.shareMinor;
        member.netBalanceMinor -= s.shareMinor;
      }
    }
  }

  for (const st of params.settlements) {
    const from = map.get(st.fromUserId);
    const to = map.get(st.toUserId);
    if (from) {
      from.settledPaidMinor += st.amountMinor;
      from.netBalanceMinor += st.amountMinor;
    }
    if (to) {
      to.settledReceivedMinor += st.amountMinor;
      to.netBalanceMinor -= st.amountMinor;
    }
  }

  for (const b of map.values()) {
    b.amountOwedMinor = b.netBalanceMinor < 0 ? -b.netBalanceMinor : 0;
    b.amountToReceiveMinor = b.netBalanceMinor > 0 ? b.netBalanceMinor : 0;
  }

  return Array.from(map.values());
}

/**
 * Generates minimal suggested settlement transactions from debtors to creditors.
 */
export function calculateSuggestedSettlements(
  balances: GroupMemberBalanceDTO[]
): SuggestedSettlementDTO[] {
  const debtors = balances
    .filter((b) => b.netBalanceMinor < 0)
    .map((b) => ({ userId: b.userId, fullName: b.fullName, amount: -b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount);

  const creditors = balances
    .filter((b) => b.netBalanceMinor > 0)
    .map((b) => ({ userId: b.userId, fullName: b.fullName, amount: b.netBalanceMinor }))
    .sort((a, b) => b.amount - a.amount);

  const suggestions: SuggestedSettlementDTO[] = [];
  let i = 0;
  let j = 0;

  while (i < debtors.length && j < creditors.length) {
    const debtor = debtors[i];
    const creditor = creditors[j];
    const settleAmount = Math.min(debtor.amount, creditor.amount);

    if (settleAmount > 0) {
      suggestions.push({
        fromUserId: debtor.userId,
        fromUserName: debtor.fullName,
        toUserId: creditor.userId,
        toUserName: creditor.fullName,
        amountMinor: settleAmount,
      });
    }

    debtor.amount -= settleAmount;
    creditor.amount -= settleAmount;

    if (debtor.amount === 0) i++;
    if (creditor.amount === 0) j++;
  }

  return suggestions;
}
