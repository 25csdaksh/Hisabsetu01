import { Router } from 'express';
import {
  confirmUpiSettlementSchema,
  createGroupExpenseSchema,
  createGroupSchema,
  createSettlementSchema,
  groupExpenseQuerySchema,
  initiateUpiSettlementSchema,
  inviteGroupMemberSchema,
  updateGroupExpenseSchema,
  updateGroupSchema,
  updateMemberRoleSchema,
} from '@hisabsetu/validation';
import { groupController } from '../controllers/group.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { strictOtpRateLimiter } from '../middleware/rateLimiter.js';
import { validateBody, validateQuery } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = Router();
router.use(requireAuth);

// Groups
router.post('/', validateBody(createGroupSchema), asyncHandler(groupController.create));
router.get('/', asyncHandler(groupController.list));
router.get('/:groupId', asyncHandler(groupController.getById));
router.patch('/:groupId', validateBody(updateGroupSchema), asyncHandler(groupController.update));
router.patch('/:groupId/archive', asyncHandler(groupController.archive));
router.patch('/:groupId/restore', asyncHandler(groupController.restore));
router.post('/:groupId/leave', asyncHandler(groupController.leave));
router.delete('/:groupId', asyncHandler(groupController.remove));

// Members
router.get('/:groupId/members', asyncHandler(groupController.listMembers));
router.patch(
  '/:groupId/members/:memberId/role',
  validateBody(updateMemberRoleSchema),
  asyncHandler(groupController.updateMemberRole)
);
router.delete('/:groupId/members/:memberId', asyncHandler(groupController.removeMember));
router.get('/:groupId/activity', asyncHandler(groupController.auditLogs));

// Group Invitations
router.post(
  '/:groupId/invitations',
  strictOtpRateLimiter,
  validateBody(inviteGroupMemberSchema),
  asyncHandler(groupController.createInvitation)
);
router.get('/:groupId/invitations', asyncHandler(groupController.listGroupInvitations));
router.delete('/:groupId/invitations/:invitationId', asyncHandler(groupController.revokeInvitation));

// Group Expenses
router.post(
  '/:groupId/expenses',
  validateBody(createGroupExpenseSchema),
  asyncHandler(groupController.createExpense)
);
router.get(
  '/:groupId/expenses',
  validateQuery(groupExpenseQuerySchema),
  asyncHandler(groupController.listExpenses)
);
router.get('/:groupId/expenses/:expenseId', asyncHandler(groupController.getExpense));
router.patch(
  '/:groupId/expenses/:expenseId',
  validateBody(updateGroupExpenseSchema),
  asyncHandler(groupController.updateExpense)
);
router.delete('/:groupId/expenses/:expenseId', asyncHandler(groupController.deleteExpense));

// Balances & Summary
router.get('/:groupId/balances', asyncHandler(groupController.balances));
router.get('/:groupId/balances/:memberId', asyncHandler(groupController.memberBalance));
router.get('/:groupId/summary', asyncHandler(groupController.summary));
router.get('/:groupId/settlement-suggestions', asyncHandler(groupController.suggestions));

// Settlements
router.post(
  '/:groupId/settlements',
  validateBody(createSettlementSchema),
  asyncHandler(groupController.createSettlement)
);
router.get('/:groupId/settlements', asyncHandler(groupController.listSettlements));
router.get('/:groupId/settlements/:settlementId', asyncHandler(groupController.getSettlement));
router.post(
  '/:groupId/settlements/:settlementId/reverse',
  asyncHandler(groupController.reverseSettlement)
);
router.post(
  '/:groupId/settlements/upi/initiate',
  validateBody(initiateUpiSettlementSchema),
  asyncHandler(groupController.initiateUpiSettlement)
);
router.post(
  '/:groupId/settlements/:settlementId/upi/confirm',
  validateBody(confirmUpiSettlementSchema),
  asyncHandler(groupController.confirmUpiSettlement)
);

export const groupRoutes = router;
