import { SUPPORTED_CURRENCIES, type CurrencyCode } from '@hisabsetu/constants';

/**
 * Converts a major currency amount (e.g., 125.50) to integer minor units (e.g., 12550).
 * Uses string-safe rounding to prevent IEEE-754 floating-point drift.
 */
export function toMinorUnits(amountMajor: number, currency: CurrencyCode = 'INR'): number {
  if (!Number.isFinite(amountMajor)) {
    throw new Error('Amount must be a finite number');
  }
  const digits = SUPPORTED_CURRENCIES[currency]?.minorDigits ?? 2;
  const factor = 10 ** digits;
  return Math.round((amountMajor + Number.EPSILON) * factor);
}

/**
 * Converts integer minor units (e.g., 12550) to major currency number (e.g., 125.5).
 */
export function fromMinorUnits(amountMinor: number, currency: CurrencyCode = 'INR'): number {
  const digits = SUPPORTED_CURRENCIES[currency]?.minorDigits ?? 2;
  const factor = 10 ** digits;
  return amountMinor / factor;
}

/**
 * Formats integer minor units as a localized currency string.
 */
export function formatCurrency(amountMinor: number, currency: CurrencyCode = 'INR'): string {
  const info = SUPPORTED_CURRENCIES[currency] ?? SUPPORTED_CURRENCIES.INR;
  const major = fromMinorUnits(amountMinor, currency);
  const locale = currency === 'INR' ? 'en-IN' : 'en-US';
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: info.code,
    minimumFractionDigits: info.minorDigits,
    maximumFractionDigits: info.minorDigits,
  }).format(major);
}

/**
 * Safely sums integer minor unit values.
 */
export function sumMinorUnits(values: number[]): number {
  return values.reduce((acc, v) => {
    if (!Number.isInteger(v)) {
      throw new Error(`Expected integer minor unit, received ${v}`);
    }
    return acc + v;
  }, 0);
}
