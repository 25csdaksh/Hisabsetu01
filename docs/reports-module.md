# HisabSetu — Reports Module

## Report Types (`apps/api/src/services/report.service.ts`)
- `daily`, `weekly`, `monthly`, `yearly`, and `custom` date-range reports.
- Supports filtering by `category`, `walletId`, `paymentMethod`, `minAmountMinor`, `maxAmountMinor`, and `search` keyword, with server-side pagination (`page`, `limit`).

## Web & Mobile UI
- **Web (`apps/web/src/pages/ReportsPage.tsx`)**: Period tabs, filter bar, summary cards, Recharts BarChart trend, category & payment breakdown lists, and paginated expense table.
- **Mobile (`apps/mobile/app/(tabs)/reports.tsx`)**: Period & category filter chips, currency-grouped summary card, category progress bars, and recent matching expenses.
