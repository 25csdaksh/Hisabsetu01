# HisabSetu — Group Database Schema

## Collections
1. `groups` (`GroupModel`): `name`, `description`, `imageUrl`, `category` (`friends|family|roommates|trip|office|other`), `currency`, `createdByUserId`, `status` (`active|archived`), `isArchived`.
2. `group_members` (`GroupMemberModel`): `groupId`, `userId`, `role` (`admin|member`), `status` (`active|left|removed`), `invitedByUserId`, `joinedAt`. Unique index `{ groupId: 1, userId: 1 }`.
3. `group_invitations` (`GroupInvitationModel`): `groupId`, `invitedByUserId`, `inviteeEmail`, `inviteeUserId`, `tokenHash` (unique), `status` (`pending|accepted|rejected|expired|revoked`), `expiresAt`, `acceptedAt`, `revokedAt`.
4. `group_expenses` (`GroupExpenseModel`): `groupId`, `title`, `totalAmountMinor`, `currency`, `paidByUserId`, `category`, `description`, `notes`, `expenseDate`, `splitMethod`, `splits[]`, `status` (`active|deleted`), `createdByUserId`, `updatedByUserId`, `idempotencyKey`. Partial unique index `{ groupId: 1, createdByUserId: 1, idempotencyKey: 1 }` with `partialFilterExpression: { idempotencyKey: { $type: 'string' } }`.
5. `group_settlements` (`GroupSettlementModel`): `groupId`, `fromUserId`, `toUserId`, `amountMinor`, `currency`, `status` (`completed|cancelled|reversed`), `notes`, `settledAt`, `recordedByUserId`, `reversedAt`, `reversedByUserId`, `idempotencyKey`.
6. `group_audit_logs` (`GroupAuditLogModel`): `groupId`, `actorUserId`, `action`, `entityType`, `entityId`, `before`, `after`, `createdAt`.
