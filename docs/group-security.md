# HisabSetu — Group Security Controls

- **Membership & Role Enforcement**: Every `/api/v1/groups/:groupId/*` endpoint calls `assertGroupAccess` (verifying active `GroupMember`) or `assertGroupAdmin`.
- **Last-Admin & Balance Safeguards**: Last active admin cannot leave or be demoted/removed; members with non-zero balances cannot be removed or leave.
- **Invitation Security**: 32-byte CSPRNG token stored only as `SHA-256` hash (`tokenHash`), 72-hour expiry, single-use atomic status transition, email-match check on accept/reject, and rate limiting.
- **IDOR Prevention**: Non-members receive `403 FORBIDDEN`; cross-group expense/settlement IDs are scoped by `groupId`.
