# HisabSetu — Group Expense Architecture

## Domain Separation
Group expenses (`group_expenses`) and group settlements (`group_settlements`) are strictly isolated from personal wallets (`wallets`), personal expenses (`expenses`), and personal dashboard/reports (`/api/v1/dashboard`, `/api/v1/reports`). Creating a group expense never debits a personal wallet, and recording a settlement never creates personal income or personal expense records.

## Backend Modules
- `group.service.ts`: Group CRUD, archive/restore, leave, delete, member role & removal safeguards, audit logs.
- `groupInvitation.service.ts`: Secure hashed token invitations via Brevo email, accept/reject/revoke.
- `groupLedger.service.ts`: Shared expense splitting, canonical net balance calculation, settlement suggestions, partial/full settlements, and reversals.
