import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const REFRESH_TOKEN_KEY = 'hisabsetu_refresh_token';

/**
 * Stores refresh token in native Keychain (iOS) / Keystore (Android).
 * Never uses AsyncStorage or localStorage for refresh tokens.
 */
export const secureStorage = {
  async getRefreshToken(): Promise<string | null> {
    if (Platform.OS === 'web') return null;
    return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  },

  async setRefreshToken(token: string): Promise<void> {
    if (Platform.OS === 'web') return;
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, token, {
      keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async clearRefreshToken(): Promise<void> {
    if (Platform.OS === 'web') return;
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  },
};
