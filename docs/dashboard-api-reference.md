# HisabSetu — Dashboard & Reports API Reference

All endpoints require `Authorization: Bearer <accessToken>`.

## Dashboard (`/api/v1/dashboard`)
- `GET /overview` — Multi-currency wallet balances, today/week/month/year expense KPIs, period comparison, highest expense, top category, factual insights.
- `GET /expense-trend?preset=&granularity=&startDate=&endDate=` — Daily/weekly/monthly/yearly spending trend points.
- `GET /category-breakdown?preset=&startDate=&endDate=` — Category totals, counts, percentages, and averages.
- `GET /wallet-overview?preset=&startDate=&endDate=` — Wallet balances and wallet-wise expense totals (transfers excluded).
- `GET /payment-breakdown?preset=&startDate=&endDate=` — Payment method totals, counts, and percentages.
- `GET /recent-transactions?limit=` — Combined recent expenses and wallet transfers.
- `GET /top-categories?preset=&limit=` — Highest spending categories.

## Reports (`/api/v1/reports`)
- `GET /?reportType=&preset=&startDate=&endDate=&category=&walletId=&paymentMethod=&minAmountMinor=&maxAmountMinor=&search=&page=&limit=` — Comprehensive filtered report with trend, breakdowns, comparison, and paginated matching expenses.
