# HisabSetu — Group API Reference

All endpoints require `Authorization: Bearer <accessToken>`.

## Groups (`/api/v1/groups`)
- `POST /`, `GET /`, `GET /:groupId`, `PATCH /:groupId`, `PATCH /:groupId/archive`, `PATCH /:groupId/restore`, `POST /:groupId/leave`, `DELETE /:groupId`
- `GET /:groupId/members`, `PATCH /:groupId/members/:memberId/role`, `DELETE /:groupId/members/:memberId`, `GET /:groupId/activity`

## Invitations
- `POST /api/v1/groups/:groupId/invitations`, `GET /api/v1/groups/:groupId/invitations`, `DELETE /api/v1/groups/:groupId/invitations/:invitationId`
- `GET /api/v1/invitations/pending`, `POST /api/v1/invitations/:token/accept`, `POST /api/v1/invitations/:token/reject`

## Expenses, Balances & Settlements (`/api/v1/groups/:groupId`)
- `POST /expenses`, `GET /expenses`, `GET /expenses/:expenseId`, `PATCH /expenses/:expenseId`, `DELETE /expenses/:expenseId`
- `GET /balances`, `GET /balances/:memberId`, `GET /summary`, `GET /settlement-suggestions`
- `POST /settlements`, `GET /settlements`, `GET /settlements/:settlementId`, `POST /settlements/:settlementId/reverse`
