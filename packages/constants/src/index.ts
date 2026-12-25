export const DEFAULT_EXPENSE_CATEGORIES = [
  { key: 'food_dining', name: 'Food & Dining', icon: 'utensils', color: '#F97316' },
  { key: 'transportation', name: 'Transportation', icon: 'bus', color: '#2563EB' },
  { key: 'shopping', name: 'Shopping', icon: 'shopping-bag', color: '#9333EA' },
  { key: 'education', name: 'Education', icon: 'graduation-cap', color: '#06B6D4' },
  { key: 'entertainment', name: 'Entertainment', icon: 'film', color: '#EC4899' },
  { key: 'healthcare', name: 'Healthcare', icon: 'heart-pulse', color: '#16A34A' },
  { key: 'bills_utilities', name: 'Bills & Utilities', icon: 'file-text', color: '#EF4444' },
  { key: 'rent', name: 'Rent', icon: 'home', color: '#4F46E5' },
  { key: 'travel', name: 'Travel', icon: 'plane', color: '#0284C7' },
  { key: 'personal_care', name: 'Personal Care', icon: 'sparkles', color: '#A855F7' },
  { key: 'groceries', name: 'Groceries', icon: 'shopping-cart', color: '#65A30D' },
  { key: 'fuel', name: 'Fuel', icon: 'fuel', color: '#D97706' },
  { key: 'mobile_internet', name: 'Mobile & Internet', icon: 'wifi', color: '#0EA5E9' },
  { key: 'other', name: 'Other', icon: 'circle-dot', color: '#6B7280' },
] as const;

const CATEGORY_COLOR_MAP: Record<string, string> = {
  food: '#F97316',
  'food & dining': '#F97316',
  travel: '#2563EB',
  transportation: '#2563EB',
  shopping: '#9333EA',
  bills: '#EF4444',
  'bills & utilities': '#EF4444',
  health: '#16A34A',
  healthcare: '#16A34A',
  education: '#06B6D4',
  entertainment: '#EC4899',
  groceries: '#65A30D',
  fuel: '#D97706',
  rent: '#4F46E5',
  'personal care': '#A855F7',
  'mobile & internet': '#0EA5E9',
  other: '#6B7280',
};

const FALLBACK_CATEGORY_COLORS = [
  '#E11D48',
  '#7C3AED',
  '#0D9488',
  '#CA8A04',
  '#0369A1',
  '#C026D3',
  '#4D7C0F',
  '#EA580C',
] as const;

export function getCategoryColor(category: string): string {
  const normalized = category.trim().toLowerCase();
  if (CATEGORY_COLOR_MAP[normalized]) return CATEGORY_COLOR_MAP[normalized];
  let hash = 0;
  for (let i = 0; i < normalized.length; i++) {
    hash = (hash * 31 + normalized.charCodeAt(i)) >>> 0;
  }
  return FALLBACK_CATEGORY_COLORS[hash % FALLBACK_CATEGORY_COLORS.length];
}

export const WALLET_TYPES = [
  'cash',
  'bank',
  'upi',
  'digital_wallet',
  'custom',
] as const;

export type WalletType = (typeof WALLET_TYPES)[number];

export const WALLET_TYPE_LABELS: Record<WalletType, string> = {
  cash: 'Cash Wallet',
  bank: 'Bank Account',
  upi: 'UPI Tracking Wallet',
  digital_wallet: 'Digital Wallet',
  custom: 'Custom Wallet',
};

export const PAYMENT_METHODS = [
  'cash',
  'upi',
  'debit_card',
  'credit_card',
  'net_banking',
  'digital_wallet',
  'other',
] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  debit_card: 'Debit Card',
  credit_card: 'Credit Card',
  net_banking: 'Net Banking',
  digital_wallet: 'Digital Wallet',
  other: 'Other',
};

export const SUPPORTED_CURRENCIES = {
  INR: { code: 'INR', symbol: '₹', name: 'Indian Rupee', minorDigits: 2 },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar', minorDigits: 2 },
  EUR: { code: 'EUR', symbol: '€', name: 'Euro', minorDigits: 2 },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound', minorDigits: 2 },
  AED: { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', minorDigits: 2 },
} as const;

export type CurrencyCode = keyof typeof SUPPORTED_CURRENCIES;

export const SUPPORTED_LANGUAGES = ['en', 'hi', 'gu'] as const;
export type LanguageCode = (typeof SUPPORTED_LANGUAGES)[number];

export const THEME_PREFERENCES = ['light', 'dark', 'system'] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const DATE_FORMATS = ['DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY-MM-DD'] as const;
export type DateFormat = (typeof DATE_FORMATS)[number];

export const TIME_FORMATS = ['12h', '24h'] as const;
export type TimeFormat = (typeof TIME_FORMATS)[number];

export const FIRST_DAY_OF_WEEK = ['sunday', 'monday', 'saturday'] as const;
export type FirstDayOfWeek = (typeof FIRST_DAY_OF_WEEK)[number];

export const SPLIT_METHODS = ['equal', 'exact', 'percentage', 'shares'] as const;
export type SplitMethod = (typeof SPLIT_METHODS)[number];

export const ACTIVE_SPLIT_METHODS = ['equal', 'exact', 'percentage'] as const;
export type ActiveSplitMethod = (typeof ACTIVE_SPLIT_METHODS)[number];

export const SPLIT_METHOD_LABELS: Record<SplitMethod, string> = {
  equal: 'Equal',
  exact: 'Custom',
  percentage: 'Percentage',
  shares: 'Shares (Legacy)',
};

export const GROUP_CATEGORIES = [
  'friends',
  'family',
  'roommates',
  'trip',
  'office',
  'other',
] as const;
export type GroupCategory = (typeof GROUP_CATEGORIES)[number];

export const GROUP_CATEGORY_LABELS: Record<GroupCategory, string> = {
  friends: 'Friends',
  family: 'Family',
  roommates: 'Roommates',
  trip: 'Trip',
  office: 'Office',
  other: 'Other',
};

export const EXPORT_FORMATS = ['csv', 'pdf', 'json', 'zip'] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const EXPORT_TYPES = [
  'all',
  'expenses',
  'wallets',
  'groups',
  'settlements',
  'receipts',
  'notifications',
  'profile',
] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

export const EXPORT_STATUSES = [
  'queued',
  'processing',
  'completed',
  'failed',
  'expired',
  'cancelled',
] as const;
export type ExportStatus = (typeof EXPORT_STATUSES)[number];

export const BACKUP_STATUSES = [
  'queued',
  'processing',
  'completed',
  'failed',
  'expired',
  'deleted',
] as const;
export type BackupStatus = (typeof BACKUP_STATUSES)[number];

export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const OCR_LANGUAGES = ['eng', 'hin', 'guj'] as const;
export type OcrLanguage = (typeof OCR_LANGUAGES)[number];

export const OCR_LANGUAGE_LABELS: Record<OcrLanguage, string> = {
  eng: 'English',
  hin: 'Hindi (हिन्दी)',
  guj: 'Gujarati (ગુજરાતી)',
};

export const NOTIFICATION_TYPES = [
  'expense_added',
  'expense_updated',
  'group_invitation',
  'group_expense_added',
  'group_settlement_recorded',
  'group_settlement_reversed',
  'group_member_updated',
  'settlement_request',
  'receipt_processed',
  'receipt_failed',
  'reminder_due',
  'security_alert',
  'account_notice',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const REMINDER_TYPES = [
  'personal',
  'expense_entry',
  'group_settlement',
  'custom',
] as const;
export type ReminderType = (typeof REMINDER_TYPES)[number];

export const NOTIFICATION_CHANNELS = ['in_app', 'push', 'email'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const OTP_EXPIRY_MINUTES = 10;
export const OTP_RESEND_COOLDOWN_SECONDS = 60;
export const MAX_LOGIN_ATTEMPTS = 5;
export const LOGIN_LOCK_MINUTES = 15;
