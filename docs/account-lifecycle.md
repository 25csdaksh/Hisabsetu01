# Account Lifecycle

## Deactivation (`POST /api/v1/settings/deactivate`)
- Requires current password and explicit `confirmDeactivate: true`.
- Sets `User.accountStatus = 'suspended'`, revokes all active sessions, clears refresh cookie, and logs both `SecurityEvent` and `AuditLog`.
- Financial records are retained intact while login access is blocked.

## Permanent Deletion (`POST /api/v1/settings/delete-account`)
- Requires current password and exact confirmation phrase `DELETE MY ACCOUNT`.
- **Group Ownership Guard**: If the user is the sole active admin of an active group with other active members, deletion is blocked (`409 Conflict`) until ownership is transferred or the group is left/archived.
- **Cleanup**: Deletes private files (exports, backups, receipt scans), personal wallets, expenses, transfers, notifications, reminders, tokens, and `UserProfile`, while anonymizing the `User` document (`accountStatus: 'deleted'`) so shared group ledgers (`GroupExpense`, `GroupSettlement`) remain consistent for other members.
