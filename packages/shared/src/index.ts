import type {
  CurrencyCode,
  ExportFormat,
  LanguageCode,
  NotificationType,
  PaymentMethod,
  SplitMethod,
  ThemePreference,
  WalletType,
} from '@hisabsetu/constants';

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: PaginationMeta;
}

export interface UserNotificationPreferences {
  expenseAlerts: boolean;
  groupAlerts: boolean;
  settlementAlerts: boolean;
  securityAlerts: boolean;
  pushEnabled: boolean;
}

export interface UserDTO {
  id: string;
  fullName: string;
  email: string;
  isEmailVerified: boolean;
  avatarUrl?: string;
  phoneNumber?: string;
  preferredCurrency: CurrencyCode;
  language: LanguageCode;
  theme: ThemePreference;
  dateFormat: string;
  timeFormat: '12h' | '24h';
  defaultWalletId?: string;
  notificationPreferences: UserNotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface AuthTokensDTO {
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

export interface SessionDTO {
  id: string;
  deviceInfo?: string;
  userAgent?: string;
  ipAddress?: string;
  lastUsedAt: string;
  expiresAt: string;
  createdAt: string;
  isCurrent?: boolean;
}

export interface WalletDTO {
  id: string;
  userId: string;
  name: string;
  type: WalletType;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  currency: CurrencyCode;
  description?: string;
  icon?: string;
  color?: string;
  isDefault: boolean;
  isActive: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WalletTransferDTO {
  id: string;
  userId: string;
  fromWalletId: string;
  toWalletId: string;
  fromWalletName?: string;
  toWalletName?: string;
  amountMinor: number;
  currency: CurrencyCode;
  notes?: string;
  transferDate: string;
  status: 'completed' | 'reversed';
  linkedDebitTransactionId: string;
  linkedCreditTransactionId: string;
  idempotencyKey?: string;
  createdAt: string;
}

export interface FinancialTransactionDTO {
  id: string;
  type: 'expense' | 'wallet_transfer';
  title: string;
  amountMinor: number;
  currency: CurrencyCode;
  transactionDate: string;
  walletId: string;
  walletName?: string;
  toWalletId?: string;
  toWalletName?: string;
  category?: string;
  paymentMethod?: PaymentMethod;
  notes?: string;
  createdAt: string;
}

export interface ExpenseCategoryDTO {
  id: string;
  userId?: string;
  key: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  isActive: boolean;
}

export interface AttachmentDTO {
  id: string;
  userId: string;
  expenseId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  storageProvider: string;
  url: string;
  createdAt: string;
}

export interface ExpenseDTO {
  id: string;
  userId: string;
  walletId: string;
  walletName?: string;
  title: string;
  amountMinor: number;
  currency: CurrencyCode;
  category: string;
  subcategory?: string;
  transactionDate: string;
  transactionTime?: string;
  paymentMethod: PaymentMethod;
  description?: string;
  notes?: string;
  tags: string[];
  location?: string;
  attachmentIds: string[];
  attachments?: AttachmentDTO[];
  receiptId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMemberDTO {
  id: string;
  groupId: string;
  userId: string;
  fullName: string;
  email: string;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface GroupInvitationDTO {
  id: string;
  groupId: string;
  groupName?: string;
  invitedByUserId: string;
  invitedByName?: string;
  inviteeEmail: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
  createdAt: string;
}

export interface GroupSplitShareDTO {
  userId: string;
  userName?: string;
  shareMinor: number;
  percentage?: number;
  shares?: number;
}

export interface GroupExpenseDTO {
  id: string;
  groupId: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  paidByUserId: string;
  paidByName?: string;
  category: string;
  description?: string;
  expenseDate: string;
  splitMethod: SplitMethod;
  splits: GroupSplitShareDTO[];
  createdByUserId: string;
  createdAt: string;
}

export interface GroupSettlementDTO {
  id: string;
  groupId: string;
  fromUserId: string;
  fromUserName?: string;
  toUserId: string;
  toUserName?: string;
  amountMinor: number;
  currency: CurrencyCode;
  status: 'partial' | 'completed';
  notes?: string;
  settledAt: string;
  createdAt: string;
}

export interface GroupMemberBalanceDTO {
  userId: string;
  fullName: string;
  totalPaidMinor: number;
  totalShareMinor: number;
  netBalanceMinor: number; // positive = owed to user, negative = user owes
}

export interface SuggestedSettlementDTO {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountMinor: number;
}

export interface GroupDTO {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  currency: CurrencyCode;
  createdByUserId: string;
  members: GroupMemberDTO[];
  totalExpensesMinor?: number;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationDTO {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ExportJobDTO {
  id: string;
  userId: string;
  format: ExportFormat;
  type: string;
  status: 'pending' | 'completed' | 'failed';
  fileName?: string;
  downloadUrl?: string;
  createdAt: string;
}

export interface DashboardOverviewDTO {
  todayExpensesMinor: number;
  weekExpensesMinor: number;
  monthExpensesMinor: number;
  yearExpensesMinor: number;
  periodExpensesMinor: number;
  totalWalletBalanceMinor: number;
  totalTransactionsCount: number;
  currency: CurrencyCode;
  walletSummary: Array<{
    id: string;
    name: string;
    type: WalletType;
    currentBalanceMinor: number;
    color?: string;
  }>;
  categoryBreakdown: Array<{
    category: string;
    totalMinor: number;
    count: number;
    percentage: number;
  }>;
  paymentMethodBreakdown: Array<{
    paymentMethod: PaymentMethod;
    totalMinor: number;
    count: number;
  }>;
}

export interface OcrExtractedDataDTO {
  receiptId: string;
  merchantName?: string;
  totalAmountMinor?: number;
  date?: string;
  taxAmountMinor?: number;
  invoiceNumber?: string;
  lineItems: Array<{ description: string; amountMinor?: number }>;
  suggestedCategory: string;
  rawText: string;
  confidence: number;
  isPossibleDuplicate: boolean;
}
