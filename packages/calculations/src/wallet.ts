/**
 * Calculates the wallet balance delta when an expense is created, updated, or deleted.
 * Expenses always decrease wallet balance.
 */
export function calculateExpenseCreateDelta(amountMinor: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units');
  }
  return -amountMinor;
}

export function calculateExpenseDeleteDelta(amountMinor: number): number {
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Expense amount must be a positive integer in minor units');
  }
  return amountMinor;
}

/**
 * Returns wallet balance adjustments when editing an expense.
 * If wallet changed, old wallet gets +oldAmountMinor and new wallet gets -newAmountMinor.
 * If wallet is the same, wallet gets (oldAmountMinor - newAmountMinor).
 */
export function calculateExpenseEditDeltas(params: {
  oldWalletId: string;
  newWalletId: string;
  oldAmountMinor: number;
  newAmountMinor: number;
}): Array<{ walletId: string; deltaMinor: number }> {
  const { oldWalletId, newWalletId, oldAmountMinor, newAmountMinor } = params;
  if (!Number.isInteger(oldAmountMinor) || oldAmountMinor <= 0) {
    throw new Error('Old expense amount must be a positive integer');
  }
  if (!Number.isInteger(newAmountMinor) || newAmountMinor <= 0) {
    throw new Error('New expense amount must be a positive integer');
  }

  if (oldWalletId === newWalletId) {
    const diff = oldAmountMinor - newAmountMinor;
    return diff === 0 ? [] : [{ walletId: oldWalletId, deltaMinor: diff }];
  }

  return [
    { walletId: oldWalletId, deltaMinor: oldAmountMinor },
    { walletId: newWalletId, deltaMinor: -newAmountMinor },
  ];
}

/**
 * Validates and computes deltas for a wallet-to-wallet transfer.
 */
export function calculateTransferDeltas(params: {
  fromWalletId: string;
  toWalletId: string;
  fromWalletBalanceMinor: number;
  amountMinor: number;
}): { fromDeltaMinor: number; toDeltaMinor: number } {
  const { fromWalletId, toWalletId, fromWalletBalanceMinor, amountMinor } = params;
  if (fromWalletId === toWalletId) {
    throw new Error('Source and destination wallets must be different');
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    throw new Error('Transfer amount must be a positive integer');
  }
  if (fromWalletBalanceMinor < amountMinor) {
    throw new Error('Insufficient balance in source wallet');
  }
  return {
    fromDeltaMinor: -amountMinor,
    toDeltaMinor: amountMinor,
  };
}
