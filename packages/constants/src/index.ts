export const DEFAULT_EXPENSE_CATEGORIES = [
  { key: 'food_dining', name: 'Food & Dining', icon: 'utensils', color: '#065F46' },
  { key: 'transportation', name: 'Transportation', icon: 'bus', color: '#0F766E' },
  { key: 'shopping', name: 'Shopping', icon: 'shopping-bag', color: '#047857' },
  { key: 'education', name: 'Education', icon: 'graduation-cap', color: '#115E59' },
  { key: 'entertainment', name: 'Entertainment', icon: 'film', color: '#059669' },
  { key: 'healthcare', name: 'Healthcare', icon: 'heart-pulse', color: '#DC2626' },
  { key: 'bills_utilities', name: 'Bills & Utilities', icon: 'file-text', color: '#D97706' },
  { key: 'rent', name: 'Rent', icon: 'home', color: '#1E40AF' },
  { key: 'travel', name: 'Travel', icon: 'plane', color: '#0284C7' },
  { key: 'personal_care', name: 'Personal Care', icon: 'sparkles', color: '#7C3AED' },
  { key: 'groceries', name: 'Groceries', icon: 'shopping-cart', color: '#15803D' },
  { key: 'fuel', name: 'Fuel', icon: 'fuel', color: '#B45309' },
  { key: 'mobile_internet', name: 'Mobile & Internet', icon: 'wifi', color: '#2563EB' },
  { key: 'other', name: 'Other', icon: 'circle-dot', color: '#4B5563' },
] as const;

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

export const EXPORT_FORMATS = ['csv', 'json', 'zip'] as const;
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
