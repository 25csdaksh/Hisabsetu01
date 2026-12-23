# HisabSetu — Group Balance Ledger

- Member net balances are derived canonically from active `group_expenses` (`isDeleted: false`) and completed `group_settlements` (`status: 'completed'`).
- For each expense: payer's `netBalanceMinor += totalAmountMinor`; each participant's `netBalanceMinor -= shareMinor`.
- For each completed settlement: `fromUser.netBalanceMinor += amountMinor`; `toUser.netBalanceMinor -= amountMinor`.
- **Net-Zero Invariant**: Across all members in a group, `sum(netBalanceMinor) === 0`.
- Positive `netBalanceMinor` = member is owed money (`amountToReceiveMinor`); negative = member owes money (`amountOwedMinor`).
