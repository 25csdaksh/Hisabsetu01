# HisabSetu — Group Settlement Workflow

1. **Suggestions (`GET /api/v1/groups/:groupId/settlement-suggestions`)**: Greedy matching of largest debtor to largest creditor in `@hisabsetu/calculations` (`calculateSuggestedSettlements`), minimizing transfer count without creating real transactions automatically.
2. **Recording Settlements (`POST /api/v1/groups/:groupId/settlements`)**:
   - Supports partial and full settlements.
   - Prevents overpayment (`amountMinor <= fromUser.amountOwedMinor` and `amountMinor <= toUser.amountToReceiveMinor`).
   - Enforces `idempotencyKey` to prevent duplicate settlement submissions.
3. **Reversals (`POST /api/v1/groups/:groupId/settlements/:settlementId/reverse`)**: Marks settlement `reversed` (recorder or group admin only) and preserves full audit history.
