import type {
  CurrencyCode,
  ExportFormat,
  GroupCategory,
  LanguageCode,
  NotificationChannel,
  NotificationType,
  OcrLanguage,
  PaymentMethod,
  ReminderType,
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
  inAppEnabled: boolean;
  pushEnabled: boolean;
  emailEnabled: boolean;
  expenseAlerts: boolean;
  groupAlerts: boolean;
  settlementAlerts: boolean;
  securityAlerts: boolean;
  receiptAlerts: boolean;
  reminderAlerts: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  timezone: string;
  notificationLanguage: LanguageCode;
}

export interface UserDTO {
  id: string;
  fullName: string;
  email: string;
  isEmailVerified: boolean;
  avatarUrl?: string;
  phoneNumber?: string;
  upiId?: string;
  upiDisplayName?: string;
  preferredCurrency: CurrencyCode;
  language: LanguageCode;
  theme: ThemePreference;
  dateFormat: string;
  timeFormat: '12h' | '24h';
  firstDayOfWeek?: 'sunday' | 'monday' | 'saturday';
  defaultWalletId?: string;
  notificationPreferences: UserNotificationPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface SecurityEventDTO {
  id: string;
  eventType: string;
  ipAddress?: string;
  userAgent?: string;
  createdAt: string;
}

export interface SettingsDTO {
  user: UserDTO;
  activeSessions: SessionDTO[];
  recentSecurityEvents: SecurityEventDTO[];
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
  type: 'expense' | 'wallet_transfer' | 'group_expense_share';
  title: string;
  amountMinor: number;
  currency: CurrencyCode;
  transactionDate: string;
  walletId: string;
  walletName?: string;
  toWalletId?: string;
  toWalletName?: string;
  groupId?: string;
  groupName?: string;
  totalGroupAmountMinor?: number;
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
  transactionType?: 'personal_expense' | 'group_expense';
  transactionId?: string;
  groupId?: string;
  expenseId?: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  checksum: string;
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
  status: 'active' | 'left' | 'removed';
  joinedAt: string;
}

export interface GroupInvitationDTO {
  id: string;
  groupId: string;
  groupName?: string;
  invitedByUserId: string;
  invitedByName?: string;
  inviteeEmail: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired' | 'revoked';
  expiresAt: string;
  createdAt: string;
}

export interface GroupSplitShareDTO {
  userId: string;
  userName?: string;
  shareMinor: number;
  percentage?: number;
  shares?: number;
}

export interface GroupExpensePayerDTO {
  userId: string;
  userName?: string;
  amountMinor: number;
}

export interface GroupExpenseDTO {
  id: string;
  groupId: string;
  title: string;
  totalAmountMinor: number;
  currency: CurrencyCode;
  paidByUserId: string;
  paidByName?: string;
  payers?: GroupExpensePayerDTO[];
  category: string;
  description?: string;
  notes?: string;
  expenseDate: string;
  splitMethod: SplitMethod;
  splits: GroupSplitShareDTO[];
  status: 'active' | 'deleted';
  createdByUserId: string;
  createdAt: string;
  updatedAt: string;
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
  status: 'pending' | 'completed' | 'cancelled' | 'reversed';
  paymentMethod?: 'manual' | 'upi';
  walletId?: string;
  upiId?: string;
  upiRef?: string;
  paymentStatus?: 'pending' | 'initiated' | 'paid' | 'failed' | 'cancelled';
  isUserConfirmed?: boolean;
  notes?: string;
  settledAt: string;
  createdByUserId: string;
  createdAt: string;
}

export interface GroupMemberBalanceDTO {
  userId: string;
  fullName: string;
  totalPaidMinor: number;
  totalShareMinor: number;
  settledPaidMinor: number;
  settledReceivedMinor: number;
  netBalanceMinor: number; // positive = owed to user, negative = user owes
  amountOwedMinor: number;
  amountToReceiveMinor: number;
}

export interface SuggestedSettlementDTO {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  toUserUpiId?: string;
  toUserUpiDisplayName?: string;
  amountMinor: number;
}

export interface GroupDTO {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  category: GroupCategory;
  currency: CurrencyCode;
  status: 'active' | 'archived';
  createdByUserId: string;
  members: GroupMemberDTO[];
  memberCount: number;
  totalExpensesMinor: number;
  myNetBalanceMinor?: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupSummaryDTO {
  groupId: string;
  currency: CurrencyCode;
  totalExpensesMinor: number;
  expenseCount: number;
  totalSettlementsMinor: number;
  settlementCount: number;
  outstandingTotalMinor: number;
  balances: GroupMemberBalanceDTO[];
  suggestions: SuggestedSettlementDTO[];
}

export interface GroupAuditLogDTO {
  id: string;
  groupId: string;
  actorUserId: string;
  actorName?: string;
  action: string;
  entityType: string;
  entityId?: string;
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  isRead: boolean;
  actionUrl?: string;
  priority: 'low' | 'normal' | 'high';
  channel: NotificationChannel;
  metadata?: Record<string, unknown>;
  readAt?: string;
  createdAt: string;
}

export interface DeviceTokenDTO {
  id: string;
  userId: string;
  token: string;
  platform: 'ios' | 'android' | 'web';
  deviceId?: string;
  status: 'active' | 'invalid' | 'revoked';
  lastUsedAt: string;
  createdAt: string;
}

export interface ReminderDTO {
  id: string;
  userId: string;
  title: string;
  description?: string;
  reminderType: ReminderType;
  scheduledAt: string;
  timezone: string;
  channels: NotificationChannel[];
  status: 'scheduled' | 'processing' | 'completed' | 'cancelled' | 'failed';
  lastTriggeredAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExportJobDTO {
  id: string;
  userId: string;
  exportType: string;
  format: ExportFormat;
  filters?: Record<string, unknown>;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'expired' | 'cancelled';
  progress: number;
  fileName?: string;
  fileSize?: number;
  checksum?: string;
  errorCode?: string;
  errorMessage?: string;
  downloadUrl?: string;
  requestedAt: string;
  startedAt?: string;
  completedAt?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface BackupDTO {
  id: string;
  userId: string;
  backupType: 'manual' | 'full_user_data';
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'expired' | 'deleted';
  fileName?: string;
  fileSize?: number;
  checksum?: string;
  encryptionVersion: 'none' | 'aes-256-gcm-v1';
  schemaVersion: string;
  counts?: {
    wallets: number;
    expenses: number;
    transfers: number;
    categories: number;
    groups: number;
    groupExpenses: number;
    settlements: number;
    receipts: number;
    notifications: number;
    reminders: number;
  };
  downloadUrl?: string;
  errorCode?: string;
  completedAt?: string;
  expiresAt?: string;
  createdAt: string;
}

export interface RestorePreviewDTO {
  schemaVersion: string;
  encryptionVersion: 'none' | 'aes-256-gcm-v1';
  checksumValid: boolean;
  exportedAt: string;
  counts: {
    wallets: number;
    expenses: number;
    transfers: number;
    categories: number;
    reminders: number;
  };
  conflicts: {
    existingWallets: number;
    existingExpenses: number;
    existingTransfers: number;
    existingCategories: number;
    existingReminders: number;
  };
  warnings: string[];
}

export interface RestoreConfirmResultDTO {
  restored: {
    wallets: number;
    expenses: number;
    transfers: number;
    categories: number;
    reminders: number;
  };
  skippedDuplicates: number;
  recalculatedWallets: number;
}

export interface CurrencyAmountDTO {
  currency: CurrencyCode;
  amountMinor: number;
}

export interface PeriodComparisonDTO {
  currency: CurrencyCode;
  currentMonthMinor: number;
  previousMonthMinor: number;
  differenceMinor: number;
  percentageChange: number | null;
  trend: 'up' | 'down' | 'flat' | 'no_previous_data';
  label: string;
}

export interface DashboardOverviewDTO {
  timezone: string;
  preferredCurrency: CurrencyCode;
  activeWalletsCount: number;
  defaultWalletId?: string;
  walletBalancesByCurrency: CurrencyAmountDTO[];
  todayExpensesByCurrency: CurrencyAmountDTO[];
  todayGroupSharesByCurrency?: CurrencyAmountDTO[];
  weekExpensesByCurrency: CurrencyAmountDTO[];
  monthExpensesByCurrency: CurrencyAmountDTO[];
  monthGroupSharesByCurrency?: CurrencyAmountDTO[];
  yearExpensesByCurrency: CurrencyAmountDTO[];
  yearGroupSharesByCurrency?: CurrencyAmountDTO[];
  totalTransactionsCount: number;
  averageDailyExpenseByCurrency: CurrencyAmountDTO[];
  highestSingleExpense: {
    id: string;
    title: string;
    amountMinor: number;
    currency: CurrencyCode;
    category: string;
    transactionDate: string;
  } | null;
  mostUsedCategory: {
    category: string;
    count: number;
    totalMinor: number;
    currency: CurrencyCode;
  } | null;
  periodComparison: PeriodComparisonDTO[];
  insights: string[];
}

export interface ExpenseTrendPointDTO {
  period: string;
  label: string;
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
}

export interface CategoryBreakdownItemDTO {
  category: string;
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  percentage: number;
  averageMinor: number;
}

export interface WalletAnalyticsItemDTO {
  id: string;
  name: string;
  type: WalletType;
  currency: CurrencyCode;
  icon?: string;
  color?: string;
  openingBalanceMinor: number;
  currentBalanceMinor: number;
  totalExpensesMinor: number;
  expenseCount: number;
  isDefault: boolean;
  isArchived: boolean;
  lastActivityDate?: string;
}

export interface WalletContributionDTO {
  walletId: string;
  walletName: string;
  amountMinor: number;
  count: number;
}

export interface CombinedCategoryAnalyticsItemDTO {
  category: string;
  color: string;
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  percentage: number;
  averageMinor: number;
  walletBreakdown: WalletContributionDTO[];
}

export interface WalletDetailedAnalyticsDTO {
  selectedWalletIds: string[];
  availableCurrencies: CurrencyCode[];
  activeCurrency: CurrencyCode | null;
  requiresCurrencySelection: boolean;
  totalExpensesMinor: number;
  transactionCount: number;
  averageExpenseMinor: number;
  categoryBreakdown: CombinedCategoryAnalyticsItemDTO[];
  trendPoints: ExpenseTrendPointDTO[];
  walletComparison: Array<{
    walletId: string;
    walletName: string;
    currency: CurrencyCode;
    totalMinor: number;
    count: number;
  }>;
}

export interface PaymentBreakdownItemDTO {
  paymentMethod: PaymentMethod;
  currency: CurrencyCode;
  totalMinor: number;
  count: number;
  percentage: number;
}

export interface FinancialReportDTO {
  reportType: 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom';
  timezone: string;
  startDate: string;
  endDate: string;
  totalsByCurrency: CurrencyAmountDTO[];
  transactionCount: number;
  averageDailyByCurrency: CurrencyAmountDTO[];
  highestExpense: {
    id: string;
    title: string;
    amountMinor: number;
    currency: CurrencyCode;
    category: string;
    transactionDate: string;
  } | null;
  highestSpendingDay: { date: string; totalMinor: number; currency: CurrencyCode } | null;
  trend: ExpenseTrendPointDTO[];
  categoryBreakdown: CategoryBreakdownItemDTO[];
  walletBreakdown: WalletAnalyticsItemDTO[];
  paymentBreakdown: PaymentBreakdownItemDTO[];
  comparison: PeriodComparisonDTO[];
  expenses: PaginatedResponse<ExpenseDTO>;
}

export interface OcrLineItemDTO {
  description: string;
  quantity?: number;
  unitPriceMinor?: number;
  amountMinor?: number;
}

export interface OcrExtractedDataDTO {
  receiptId: string;
  merchantName?: string;
  totalAmountMinor?: number;
  subtotalMinor?: number;
  taxAmountMinor?: number;
  discountMinor?: number;
  date?: string;
  time?: string;
  paymentMethod?: PaymentMethod;
  invoiceNumber?: string;
  currency: CurrencyCode;
  lineItems: OcrLineItemDTO[];
  suggestedCategory: string;
  rawText: string;
  confidence: number;
  requiresManualVerification: boolean;
  fieldConfidences: Record<string, number>;
  isPossibleDuplicate: boolean;
}

export interface ReceiptScanDTO {
  id: string;
  userId: string;
  attachmentId: string;
  attachmentUrl?: string;
  status: 'uploaded' | 'processing' | 'completed' | 'failed' | 'confirmed' | 'cancelled';
  ocrLanguage: OcrLanguage;
  originalFileName: string;
  mimeType: string;
  sizeBytes: number;
  extractedData?: OcrExtractedDataDTO;
  processingError?: string;
  linkedExpenseId?: string;
  createdAt: string;
  updatedAt: string;
}
