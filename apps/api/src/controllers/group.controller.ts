import type { Request, Response } from 'express';
import { calculateSuggestedSettlements } from '@hisabsetu/calculations';
import { groupService } from '../services/group.service.js';
import { groupInvitationService } from '../services/groupInvitation.service.js';
import { groupLedgerService } from '../services/groupLedger.service.js';
import { NotFoundError, UnauthorizedError } from '../utils/errors.js';

function getUserId(req: Request): string {
  if (!req.auth?.userId) throw new UnauthorizedError();
  return req.auth.userId;
}

export const groupController = {
  async create(req: Request, res: Response) {
    const group = await groupService.createGroup(getUserId(req), req.body);
    res.status(201).json({ success: true, message: 'Group created', data: { group } });
  },

  async list(req: Request, res: Response) {
    const includeArchived = req.query.includeArchived === 'true';
    const groups = await groupService.listMyGroups(getUserId(req), includeArchived);
    res.status(200).json({ success: true, data: { groups } });
  },

  async getById(req: Request, res: Response) {
    const group = await groupService.getGroupDetails(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, data: { group } });
  },

  async update(req: Request, res: Response) {
    const group = await groupService.updateGroup(
      String(req.params.groupId),
      getUserId(req),
      req.body
    );
    res.status(200).json({ success: true, message: 'Group updated', data: { group } });
  },

  async archive(req: Request, res: Response) {
    const group = await groupService.archiveGroup(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, message: 'Group archived', data: { group } });
  },

  async restore(req: Request, res: Response) {
    const group = await groupService.restoreGroup(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, message: 'Group restored', data: { group } });
  },

  async leave(req: Request, res: Response) {
    await groupService.leaveGroup(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, message: 'Left group', data: {} });
  },

  async remove(req: Request, res: Response) {
    await groupService.deleteGroup(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, message: 'Group deleted', data: {} });
  },

  async listMembers(req: Request, res: Response) {
    const members = await groupService.listMembers(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, data: { members } });
  },

  async updateMemberRole(req: Request, res: Response) {
    const members = await groupService.updateMemberRole(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.memberId),
      req.body.role
    );
    res.status(200).json({ success: true, message: 'Member role updated', data: { members } });
  },

  async removeMember(req: Request, res: Response) {
    await groupService.removeMember(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.memberId)
    );
    res.status(200).json({ success: true, message: 'Member removed', data: {} });
  },

  async auditLogs(req: Request, res: Response) {
    const logs = await groupService.getAuditLogs(String(req.params.groupId), getUserId(req));
    res.status(200).json({ success: true, data: { logs } });
  },

  // Invitations
  async createInvitation(req: Request, res: Response) {
    const result = await groupInvitationService.createInvitation(
      String(req.params.groupId),
      getUserId(req),
      req.body.email
    );
    res.status(201).json({ success: true, message: 'Invitation sent', data: result });
  },

  async listGroupInvitations(req: Request, res: Response) {
    const invitations = await groupInvitationService.listGroupInvitations(
      String(req.params.groupId),
      getUserId(req)
    );
    res.status(200).json({ success: true, data: { invitations } });
  },

  async revokeInvitation(req: Request, res: Response) {
    await groupInvitationService.revokeInvitation(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.invitationId)
    );
    res.status(200).json({ success: true, message: 'Invitation revoked', data: {} });
  },

  async listMyPendingInvitations(req: Request, res: Response) {
    const invitations = await groupInvitationService.listMyPendingInvitations(getUserId(req));
    res.status(200).json({ success: true, data: { invitations } });
  },

  async acceptInvitation(req: Request, res: Response) {
    const result = await groupInvitationService.acceptInvitation(
      String(req.params.token),
      getUserId(req)
    );
    res.status(200).json({ success: true, message: 'Invitation accepted', data: result });
  },

  async rejectInvitation(req: Request, res: Response) {
    await groupInvitationService.rejectInvitation(String(req.params.token), getUserId(req));
    res.status(200).json({ success: true, message: 'Invitation rejected', data: {} });
  },

  async acceptInvitationById(req: Request, res: Response) {
    const result = await groupInvitationService.acceptInvitationById(
      String(req.params.invitationId),
      getUserId(req)
    );
    res.status(200).json({ success: true, message: 'Invitation accepted', data: result });
  },

  async rejectInvitationById(req: Request, res: Response) {
    await groupInvitationService.rejectInvitationById(
      String(req.params.invitationId),
      getUserId(req)
    );
    res.status(200).json({ success: true, message: 'Invitation declined', data: {} });
  },

  // Group Expenses
  async createExpense(req: Request, res: Response) {
    const expense = await groupLedgerService.createExpense(
      String(req.params.groupId),
      getUserId(req),
      req.body
    );
    res.status(201).json({ success: true, message: 'Group expense created', data: { expense } });
  },

  async listExpenses(req: Request, res: Response) {
    const query = (
      req as Request & { validatedQuery?: Parameters<typeof groupLedgerService.listExpenses>[2] }
    ).validatedQuery!;
    const result = await groupLedgerService.listExpenses(
      String(req.params.groupId),
      getUserId(req),
      query
    );
    res.status(200).json({ success: true, data: result });
  },

  async getExpense(req: Request, res: Response) {
    const expense = await groupLedgerService.getExpense(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.expenseId)
    );
    res.status(200).json({ success: true, data: { expense } });
  },

  async updateExpense(req: Request, res: Response) {
    const expense = await groupLedgerService.updateExpense(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.expenseId),
      req.body
    );
    res.status(200).json({ success: true, message: 'Group expense updated', data: { expense } });
  },

  async deleteExpense(req: Request, res: Response) {
    await groupLedgerService.deleteExpense(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.expenseId)
    );
    res.status(200).json({ success: true, message: 'Group expense deleted', data: {} });
  },

  // Balances & Summary
  async balances(req: Request, res: Response) {
    const balances = await groupLedgerService.getBalances(
      String(req.params.groupId),
      getUserId(req)
    );
    res.status(200).json({ success: true, data: { balances } });
  },

  async memberBalance(req: Request, res: Response) {
    const balances = await groupLedgerService.getBalances(
      String(req.params.groupId),
      getUserId(req)
    );
    const balance = balances.find((b) => b.userId === String(req.params.memberId));
    if (!balance) throw new NotFoundError('Member balance not found');
    res.status(200).json({ success: true, data: { balance } });
  },

  async summary(req: Request, res: Response) {
    const summary = await groupLedgerService.getSummary(
      String(req.params.groupId),
      getUserId(req)
    );
    res.status(200).json({ success: true, data: summary });
  },

  async suggestions(req: Request, res: Response) {
    const userId = getUserId(req);
    const balances = await groupLedgerService.getBalances(
      String(req.params.groupId),
      userId
    );
    const suggestions = calculateSuggestedSettlements(balances);
    const enriched = await groupLedgerService.enrichSuggestionsWithUpi(suggestions, userId);
    res.status(200).json({ success: true, data: { suggestions: enriched } });
  },

  // Settlements
  async createSettlement(req: Request, res: Response) {
    const settlement = await groupLedgerService.createSettlement(
      String(req.params.groupId),
      getUserId(req),
      req.body
    );
    res.status(201).json({ success: true, message: 'Settlement recorded', data: { settlement } });
  },

  async listSettlements(req: Request, res: Response) {
    const settlements = await groupLedgerService.listSettlements(
      String(req.params.groupId),
      getUserId(req)
    );
    res.status(200).json({ success: true, data: { settlements } });
  },

  async getSettlement(req: Request, res: Response) {
    const settlement = await groupLedgerService.getSettlement(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.settlementId)
    );
    res.status(200).json({ success: true, data: { settlement } });
  },

  async reverseSettlement(req: Request, res: Response) {
    const settlement = await groupLedgerService.reverseSettlement(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.settlementId)
    );
    res.status(200).json({ success: true, message: 'Settlement reversed', data: { settlement } });
  },

  async initiateUpiSettlement(req: Request, res: Response) {
    const result = await groupLedgerService.initiateUpiSettlement(
      String(req.params.groupId),
      getUserId(req),
      req.body
    );
    res.status(201).json({ success: true, message: 'UPI payment initiated', data: result });
  },

  async confirmUpiSettlement(req: Request, res: Response) {
    const settlement = await groupLedgerService.confirmUpiSettlement(
      String(req.params.groupId),
      getUserId(req),
      String(req.params.settlementId),
      req.body.outcome
    );
    res.status(200).json({ success: true, message: 'UPI payment status updated', data: { settlement } });
  },
};
