import mongoose, { Schema, type Document, type Model } from 'mongoose';
import {
  FIRST_DAY_OF_WEEK,
  SUPPORTED_CURRENCIES,
  SUPPORTED_LANGUAGES,
  THEME_PREFERENCES,
  type CurrencyCode,
  type FirstDayOfWeek,
  type LanguageCode,
  type ThemePreference,
} from '@hisabsetu/constants';

export interface IUserProfile extends Document {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  profileImage?: string;
  phoneNumber?: string;
  upiId?: string;
  upiDisplayName?: string;
  preferredLanguage: LanguageCode;
  preferredCurrency: CurrencyCode;
  timezone: string;
  theme: ThemePreference;
  dateFormat: string;
  timeFormat: '12h' | '24h';
  firstDayOfWeek: FirstDayOfWeek;
  defaultWalletId?: mongoose.Types.ObjectId;
  notificationPreferences: {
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
    notificationLanguage: LanguageCode;
  };
  expoPushTokens: string[];
  createdAt: Date;
  updatedAt: Date;
}

const userProfileSchema = new Schema<IUserProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    profileImage: { type: String },
    phoneNumber: { type: String, trim: true, maxlength: 20 },
    upiId: { type: String, trim: true, maxlength: 320 },
    upiDisplayName: { type: String, trim: true, maxlength: 80 },
    preferredLanguage: { type: String, enum: SUPPORTED_LANGUAGES, default: 'en' },
    preferredCurrency: {
      type: String,
      enum: Object.keys(SUPPORTED_CURRENCIES),
      default: 'INR',
    },
    timezone: { type: String, default: 'Asia/Kolkata' },
    theme: { type: String, enum: THEME_PREFERENCES, default: 'light' },
    dateFormat: { type: String, default: 'DD/MM/YYYY' },
    timeFormat: { type: String, enum: ['12h', '24h'], default: '12h' },
    firstDayOfWeek: { type: String, enum: FIRST_DAY_OF_WEEK, default: 'monday' },
    defaultWalletId: { type: Schema.Types.ObjectId, ref: 'Wallet' },
    notificationPreferences: {
      inAppEnabled: { type: Boolean, default: true },
      pushEnabled: { type: Boolean, default: true },
      emailEnabled: { type: Boolean, default: true },
      expenseAlerts: { type: Boolean, default: true },
      groupAlerts: { type: Boolean, default: true },
      settlementAlerts: { type: Boolean, default: true },
      securityAlerts: { type: Boolean, default: true },
      receiptAlerts: { type: Boolean, default: true },
      reminderAlerts: { type: Boolean, default: true },
      quietHoursStart: { type: String },
      quietHoursEnd: { type: String },
      notificationLanguage: { type: String, enum: SUPPORTED_LANGUAGES, default: 'en' },
    },
    expoPushTokens: { type: [String], default: [] },
  },
  {
    timestamps: true,
    collection: 'user_profiles',
    toJSON: {
      transform(_doc, ret: Record<string, unknown>) {
        delete ret.__v;
        return ret;
      },
    },
  }
);

export const UserProfileModel: Model<IUserProfile> =
  mongoose.models.UserProfile || mongoose.model<IUserProfile>('UserProfile', userProfileSchema);
