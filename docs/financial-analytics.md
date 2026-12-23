# HisabSetu — Financial Analytics & Timezone / Multi-Currency Rules

## Timezone Boundaries (`apps/api/src/utils/timezone.ts`)
- Period boundaries (`today`, `yesterday`, `this_week`, `last_week`, `this_month`, `last_month`, `this_year`, `last_year`, `custom`) are computed in the user's IANA timezone (`Asia/Kolkata` default) via `Intl.DateTimeFormat` and converted to exact UTC `Date` instants.
- MongoDB `$dateToString` aggregations pass `timezone` so daily, weekly (`%G-W%V`), monthly (`%Y-%m`), and yearly (`%Y`) buckets never suffer off-by-one-day UTC drift.

## Multi-Currency Separation
- Monetary totals are always grouped by `currency` (`walletBalancesByCurrency`, `todayExpensesByCurrency`, etc.).
- Incompatible currencies (e.g., `INR` and `USD`) are never summed together or converted with invented exchange rates.

## Transfer & Deletion Exclusion
- `wallet_transfers` are excluded from all expense totals and wallet expense analytics.
- Soft-deleted expenses (`isDeleted: true`) are excluded at the `$match` stage of every pipeline.
- Division by zero in period comparisons returns `percentageChange: null` and `trend: 'no_previous_data'`.
