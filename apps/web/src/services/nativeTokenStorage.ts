import { Capacitor } from '@capacitor/core';
import { SecureStorage } from '@aparajita/capacitor-secure-storage';

const REFRESH_TOKEN_KEY = 'hisabsetu_refresh_token';
const STORAGE_PREFIX = 'hisabsetu_';

export interface SecureKeyValueAdapter {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<boolean>;
  remove(key: string): Promise<boolean>;
}

let customNativeCheck: (() => boolean) | null = null;
let customStorageAdapter: SecureKeyValueAdapter | null = null;
let prefixConfigured = false;

async function ensurePrefix(): Promise<void> {
  if (prefixConfigured) return;
  await SecureStorage.setKeyPrefix(STORAGE_PREFIX);
  prefixConfigured = true;
}

const defaultAdapter: SecureKeyValueAdapter = {
  async get(key: string): Promise<string | null> {
    await ensurePrefix();
    const val = await SecureStorage.get(key);
    return typeof val === 'string' && val.length > 0 ? val : null;
  },
  async set(key: string, value: string): Promise<boolean> {
    await ensurePrefix();
    await SecureStorage.set(key, value);
    return true;
  },
  async remove(key: string): Promise<boolean> {
    await ensurePrefix();
    return SecureStorage.remove(key);
  },
};

export function isNativeMobilePlatform(): boolean {
  if (customNativeCheck) return customNativeCheck();
  return Capacitor.isNativePlatform();
}

/**
 * Test-only hook to override platform detection and storage adapter without touching global Capacitor.
 */
export function __setNativeTokenStorageForTesting(
  overrides: {
    isNative?: (() => boolean) | null;
    adapter?: SecureKeyValueAdapter | null;
  } | null
): void {
  if (!overrides) {
    customNativeCheck = null;
    customStorageAdapter = null;
    return;
  }
  if (overrides.isNative !== undefined) customNativeCheck = overrides.isNative;
  if (overrides.adapter !== undefined) customStorageAdapter = overrides.adapter;
}

function getAdapter(): SecureKeyValueAdapter {
  return customStorageAdapter ?? defaultAdapter;
}

export const nativeTokenStorage = {
  async getRefreshToken(): Promise<string | null> {
    if (!isNativeMobilePlatform()) return null;
    try {
      return await getAdapter().get(REFRESH_TOKEN_KEY);
    } catch {
      return null;
    }
  },

  async setRefreshToken(token: string): Promise<boolean> {
    if (!isNativeMobilePlatform() || !token) return false;
    try {
      return await getAdapter().set(REFRESH_TOKEN_KEY, token);
    } catch {
      return false;
    }
  },

  async clearRefreshToken(): Promise<boolean> {
    if (!isNativeMobilePlatform()) return false;
    try {
      return await getAdapter().remove(REFRESH_TOKEN_KEY);
    } catch {
      return false;
    }
  },
};
