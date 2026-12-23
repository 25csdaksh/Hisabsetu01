# Currency Preferences

## Supported Currencies
Configured in `@hisabsetu/constants` (`SUPPORTED_CURRENCIES`):
- `INR` (₹, 2 minor digits — default)
- `USD` ($, 2 minor digits)
- `EUR` (€, 2 minor digits)
- `GBP` (£, 2 minor digits)
- `AED` (د.إ, 2 minor digits)

## Financial Invariants
- Changing `preferredCurrency` updates the user's display preference only.
- **No FX conversion** is performed on existing wallets, expenses, transfers, or group ledgers.
- All monetary values remain stored in integer minor units alongside their original ISO currency code.
- Multi-currency reporting continues to aggregate per-currency without mixing incompatible currencies.
