# HisabSetu — Group Expense Splitting Engine

Implemented in `@hisabsetu/calculations` (`packages/calculations/src/group.ts`):
- **Equal Split**: `base = Math.floor(total / n)`, `remainder = total % n` distributed +1 minor unit deterministically to the first `remainder` participants.
- **Exact Split**: Validates non-negative integer minor units whose sum equals `totalAmountMinor` exactly.
- **Percentage Split**: Validates percentages sum to `100` (±0.01 tolerance), floors each share, and distributes remaining minor units by largest fractional remainder.
- **Shares Split**: Validates positive shares, computes proportional shares, and distributes remaining minor units by largest fractional remainder.

All split methods guarantee `sum(splits.shareMinor) === totalAmountMinor`.
