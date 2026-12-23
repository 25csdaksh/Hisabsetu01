import type { CurrencyCode, GroupCategory, SplitMethod } from '@hisabsetu/constants';
import type {
  GroupDTO,
  GroupExpenseDTO,
  GroupInvitationDTO,
  GroupSettlementDTO,
  GroupSummaryDTO,
  PaginatedResponse,
} from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

export const mobileGroupApi = {
  listGroups() {
    return mobileApiRequest<{ groups: GroupDTO[] }>('/groups');
  },

  createGroup(payload: {
    name: string;
    description?: string;
    category: GroupCategory;
    currency: CurrencyCode;
  }) {
    return mobileApiRequest<{ group: GroupDTO }>('/groups', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getGroup(groupId: string) {
    return mobileApiRequest<{ group: GroupDTO }>(`/groups/${groupId}`);
  },

  getSummary(groupId: string) {
    return mobileApiRequest<GroupSummaryDTO>(`/groups/${groupId}/summary`);
  },

  listExpenses(groupId: string) {
    return mobileApiRequest<PaginatedResponse<GroupExpenseDTO>>(
      `/groups/${groupId}/expenses?page=1&limit=30`
    );
  },

  createExpense(
    groupId: string,
    payload: {
      title: string;
      totalAmountMinor: number;
      paidByUserId: string;
      category: string;
      expenseDate: string;
      splitMethod: SplitMethod;
      participants: Array<{ userId: string }>;
    }
  ) {
    return mobileApiRequest<{ expense: GroupExpenseDTO }>(`/groups/${groupId}/expenses`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  listSettlements(groupId: string) {
    return mobileApiRequest<{ settlements: GroupSettlementDTO[] }>(`/groups/${groupId}/settlements`);
  },

  createSettlement(
    groupId: string,
    payload: { fromUserId: string; toUserId: string; amountMinor: number; notes?: string }
  ) {
    return mobileApiRequest<{ settlement: GroupSettlementDTO }>(`/groups/${groupId}/settlements`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  inviteMember(groupId: string, email: string) {
    return mobileApiRequest<{ invitation: GroupInvitationDTO; emailSent: boolean }>(
      `/groups/${groupId}/invitations`,
      { method: 'POST', body: JSON.stringify({ email }) }
    );
  },

  listPendingInvitations() {
    return mobileApiRequest<{ invitations: GroupInvitationDTO[] }>('/invitations/pending');
  },
};
