import type { CurrencyCode, GroupCategory, SplitMethod } from '@hisabsetu/constants';
import type {
  GroupAuditLogDTO,
  GroupDTO,
  GroupExpenseDTO,
  GroupInvitationDTO,
  GroupMemberBalanceDTO,
  GroupMemberDTO,
  GroupSettlementDTO,
  GroupSummaryDTO,
  PaginatedResponse,
  SuggestedSettlementDTO,
} from '@hisabsetu/shared';
import { apiRequest } from './apiClient';

function toQs(params: Record<string, string | number | undefined>) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== '') qs.set(k, String(v));
  });
  const s = qs.toString();
  return s ? `?${s}` : '';
}

export const groupApi = {
  listGroups(includeArchived = false) {
    return apiRequest<{ groups: GroupDTO[] }>(
      `/groups${includeArchived ? '?includeArchived=true' : ''}`
    );
  },

  createGroup(payload: {
    name: string;
    description?: string;
    category: GroupCategory;
    currency: CurrencyCode;
  }) {
    return apiRequest<{ group: GroupDTO }>('/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getGroup(groupId: string) {
    return apiRequest<{ group: GroupDTO }>(`/groups/${groupId}`);
  },

  updateGroup(
    groupId: string,
    payload: { name?: string; description?: string; category?: GroupCategory }
  ) {
    return apiRequest<{ group: GroupDTO }>(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  archiveGroup(groupId: string) {
    return apiRequest<{ group: GroupDTO }>(`/groups/${groupId}/archive`, { method: 'PATCH' });
  },

  restoreGroup(groupId: string) {
    return apiRequest<{ group: GroupDTO }>(`/groups/${groupId}/restore`, { method: 'PATCH' });
  },

  leaveGroup(groupId: string) {
    return apiRequest<Record<string, never>>(`/groups/${groupId}/leave`, { method: 'POST' });
  },

  // Members & Invitations
  inviteMember(groupId: string, email: string) {
    return apiRequest<{ invitation: GroupInvitationDTO; emailSent: boolean }>(
      `/groups/${groupId}/invitations`,
      { method: 'POST', body: JSON.stringify({ email }) }
    );
  },

  listGroupInvitations(groupId: string) {
    return apiRequest<{ invitations: GroupInvitationDTO[] }>(`/groups/${groupId}/invitations`);
  },

  revokeInvitation(groupId: string, invitationId: string) {
    return apiRequest<Record<string, never>>(`/groups/${groupId}/invitations/${invitationId}`, {
      method: 'DELETE',
    });
  },

  updateMemberRole(groupId: string, memberId: string, role: 'admin' | 'member') {
    return apiRequest<{ members: GroupMemberDTO[] }>(`/groups/${groupId}/members/${memberId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    });
  },

  removeMember(groupId: string, memberId: string) {
    return apiRequest<Record<string, never>>(`/groups/${groupId}/members/${memberId}`, {
      method: 'DELETE',
    });
  },

  listPendingInvitations() {
    return apiRequest<{ invitations: GroupInvitationDTO[] }>('/invitations/pending');
  },

  acceptInvitation(token: string) {
    return apiRequest<{ groupId: string }>(`/invitations/${token}/accept`, { method: 'POST' });
  },

  rejectInvitation(token: string) {
    return apiRequest<Record<string, never>>(`/invitations/${token}/reject`, { method: 'POST' });
  },

  acceptInvitationById(invitationId: string) {
    return apiRequest<{ groupId: string }>(`/invitations/id/${invitationId}/accept`, {
      method: 'POST',
    });
  },

  declineInvitationById(invitationId: string) {
    return apiRequest<Record<string, never>>(`/invitations/id/${invitationId}/decline`, {
      method: 'POST',
    });
  },

  // Expenses
  listExpenses(groupId: string, params: Record<string, string | number | undefined>) {
    return apiRequest<PaginatedResponse<GroupExpenseDTO>>(
      `/groups/${groupId}/expenses${toQs(params)}`
    );
  },

  createExpense(
    groupId: string,
    payload: {
      title: string;
      totalAmountMinor: number;
      paidByUserId?: string;
      payers?: Array<{ userId: string; amountMinor: number }>;
      category: string;
      description?: string;
      notes?: string;
      expenseDate: string;
      splitMethod: SplitMethod;
      participants: Array<{
        userId: string;
        exactMinor?: number;
        percentage?: number;
        shares?: number;
      }>;
      idempotencyKey?: string;
    }
  ) {
    return apiRequest<{ expense: GroupExpenseDTO }>(`/groups/${groupId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteExpense(groupId: string, expenseId: string) {
    return apiRequest<Record<string, never>>(`/groups/${groupId}/expenses/${expenseId}`, {
      method: 'DELETE',
    });
  },

  // Summary, Balances & Settlements
  getSummary(groupId: string) {
    return apiRequest<GroupSummaryDTO>(`/groups/${groupId}/summary`);
  },

  getBalances(groupId: string) {
    return apiRequest<{ balances: GroupMemberBalanceDTO[] }>(`/groups/${groupId}/balances`);
  },

  getSuggestions(groupId: string) {
    return apiRequest<{ suggestions: SuggestedSettlementDTO[] }>(
      `/groups/${groupId}/settlement-suggestions`
    );
  },

  listSettlements(groupId: string) {
    return apiRequest<{ settlements: GroupSettlementDTO[] }>(`/groups/${groupId}/settlements`);
  },

  createSettlement(
    groupId: string,
    payload: {
      fromUserId: string;
      toUserId: string;
      amountMinor: number;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    return apiRequest<{ settlement: GroupSettlementDTO }>(`/groups/${groupId}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  reverseSettlement(groupId: string, settlementId: string) {
    return apiRequest<{ settlement: GroupSettlementDTO }>(
      `/groups/${groupId}/settlements/${settlementId}/reverse`,
      { method: 'POST' }
    );
  },

  initiateUpiSettlement(
    groupId: string,
    payload: {
      toUserId: string;
      amountMinor: number;
      walletId?: string | null;
      notes?: string;
      idempotencyKey?: string;
    }
  ) {
    return apiRequest<{
      settlement: GroupSettlementDTO;
      upiUri: string;
      recipientName: string;
      recipientUpiId: string;
    }>(`/groups/${groupId}/settlements/upi/initiate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  confirmUpiSettlement(
    groupId: string,
    settlementId: string,
    outcome: 'paid' | 'failed' | 'cancelled'
  ) {
    return apiRequest<{ settlement: GroupSettlementDTO }>(
      `/groups/${groupId}/settlements/${settlementId}/upi/confirm`,
      {
        method: 'POST',
        body: JSON.stringify({ outcome }),
      }
    );
  },

  getActivity(groupId: string) {
    return apiRequest<{ logs: GroupAuditLogDTO[] }>(`/groups/${groupId}/activity`);
  },
};
