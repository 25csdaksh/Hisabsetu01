# HisabSetu — Dashboard Architecture

## Backend Aggregation
- `dashboardService` (`apps/api/src/services/dashboard.service.ts`) executes user-scoped MongoDB `$facet` and `$group` aggregation pipelines on `expenses` (`isDeleted: false`).
- Active wallet balances are aggregated from `wallets` (`isArchived: false, isActive: true`), grouped by `currency`.
- All queries derive `userId` from `req.auth.userId` and read the user's configured IANA `timezone` from `user_profiles` (default `Asia/Kolkata`).

## Frontend Architecture
- **Web (`apps/web/src/pages/HomePage.tsx`)**: Uses TanStack Query with independent query keys (`['dashboard', 'overview']`, `['dashboard', 'trend', ...]`, `['dashboard', 'categories', ...]`, etc.) so secondary chart errors never block primary KPIs. Recharts is code-split into `charts-vendor` via Vite `manualChunks`.
- **Mobile (`apps/mobile/app/(tabs)/index.tsx`)**: Displays currency-grouped KPIs, category progress bars, and recent activity using lightweight native components.
