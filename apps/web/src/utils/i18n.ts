import type { LanguageCode } from '@hisabsetu/constants';

const DICTIONARY: Record<LanguageCode, Record<string, string>> = {
  en: {
    settingsTitle: 'Settings & Preferences',
    settingsSubtitle: 'Manage your profile, appearance, currency, security, and account lifecycle.',
    profileSection: 'Profile & Email',
    appearanceSection: 'Appearance',
    localeSection: 'Language & Region',
    currencySection: 'Currency Preferences',
    notificationsSection: 'Notification Preferences',
    securitySection: 'Security & Active Sessions',
    dataSection: 'Data Export & Backup',
    accountSection: 'Account Lifecycle',
    saveChanges: 'Save Changes',
  },
  hi: {
    settingsTitle: 'सेटिंग्स और प्राथमिकताएँ',
    settingsSubtitle: 'अपनी प्रोफ़ाइल, थीम, मुद्रा, सुरक्षा और खाता प्रबंधन नियंत्रित करें।',
    profileSection: 'प्रोफ़ाइल और ईमेल',
    appearanceSection: 'दिखावट (थीम)',
    localeSection: 'भाषा और क्षेत्र',
    currencySection: 'मुद्रा प्राथमिकताएँ',
    notificationsSection: 'सूचना प्राथमिकताएँ',
    securitySection: 'सुरक्षा और सक्रिय सत्र',
    dataSection: 'डेटा निर्यात और बैकअप',
    accountSection: 'खाता जीवनचक्र',
    saveChanges: 'बदलाव सहेजें',
  },
  gu: {
    settingsTitle: 'સેટિંગ્સ અને પસંદગીઓ',
    settingsSubtitle: 'તમારી પ્રોફાઇલ, થીમ, ચલણ, સુરક્ષા અને એકાઉન્ટ સેટિંગ્સ મેનેજ કરો.',
    profileSection: 'પ્રોફાઇલ અને ઇમેઇલ',
    appearanceSection: 'દેખાવ (થીમ)',
    localeSection: 'ભાષા અને પ્રદેશ',
    currencySection: 'ચલણ પસંદગીઓ',
    notificationsSection: 'સૂચના પસંદગીઓ',
    securitySection: 'સુરક્ષા અને સક્રિય સત્રો',
    dataSection: 'ડેટા નિકાસ અને બેકઅપ',
    accountSection: 'એકાઉન્ટ જીવનચક્ર',
    saveChanges: 'ફેરફારો સાચવો',
  },
};

export function tSettings(lang: LanguageCode | undefined, key: string): string {
  const dict = DICTIONARY[lang ?? 'en'] ?? DICTIONARY.en;
  return dict[key] ?? DICTIONARY.en[key] ?? key;
}
