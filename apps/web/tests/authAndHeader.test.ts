import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  apiRequest,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from '../src/services/apiClient';
import { authApi } from '../src/services/authApi';
import {
  __setNativeTokenStorageForTesting,
  type SecureKeyValueAdapter,
} from '../src/services/nativeTokenStorage';
import { resolveHeaderTitle } from '../src/components/layout/AppHeader';

function createMemorySecureStore() {
  const store = new Map<string, string>();
  const adapter: SecureKeyValueAdapter = {
    get: vi.fn(async (key: string) => store.get(key) ?? null),
    set: vi.fn(async (key: string, value: string) => {
      store.set(key, value);
      return true;
    }),
    remove: vi.fn(async (key: string) => {
      store.delete(key);
      return true;
    }),
  };
  return { store, adapter };
}

describe('Android Auth Persistence & Mobile Header', () => {
  beforeEach(() => {
    setAccessToken(null);
    setOnUnauthorized(() => undefined);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    __setNativeTokenStorageForTesting(null);
    vi.unstubAllGlobals();
  });

  it('persists native refresh token on login and restores session on restart', async () => {
    const { store, adapter } = createMemorySecureStore();
    __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.endsWith('/auth/login')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: {
                user: { id: 'u1', email: 'a@b.com', fullName: 'Daksh', theme: 'light' },
                accessToken: 'at-login',
                expiresIn: 900,
                refreshToken: 'rt-login',
              },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        if (url.endsWith('/auth/refresh')) {
          return new Response(
            JSON.stringify({
              success: true,
              data: { accessToken: 'at-restored', refreshToken: 'rt-rotated' },
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ success: false }), { status: 404 });
      })
    );

    await authApi.login({ email: 'a@b.com', password: 'password123', rememberDevice: true });
    expect(store.get('hisabsetu_refresh_token')).toBe('rt-login');

    // Simulate app restart (in-memory accessToken cleared)
    setAccessToken(null);
    const restored = await refreshAccessToken();
    expect(restored).toEqual({ status: 'ok', accessToken: 'at-restored' });
    expect(getAccessToken()).toBe('at-restored');
    expect(store.get('hisabsetu_refresh_token')).toBe('rt-rotated');
  });

  it('preserves stored refresh token during temporary 503 network outage', async () => {
    const { store, adapter } = createMemorySecureStore();
    store.set('hisabsetu_refresh_token', 'rt-valid');
    __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Service Unavailable', { status: 503 }))
    );

    const res = await refreshAccessToken();
    expect(res.status).toBe('network_error');
    expect(store.get('hisabsetu_refresh_token')).toBe('rt-valid');
  });

  it('clears stored refresh token and invokes unauthorized callback when refresh returns 401', async () => {
    const { store, adapter } = createMemorySecureStore();
    store.set('hisabsetu_refresh_token', 'rt-revoked');
    __setNativeTokenStorageForTesting({ isNative: () => true, adapter });
    setAccessToken('expired-at');

    const onUnauthorized = vi.fn();
    setOnUnauthorized(onUnauthorized);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ success: false }), { status: 401 }))
    );

    await expect(apiRequest('/dashboard/overview')).rejects.toBeDefined();
    expect(store.has('hisabsetu_refresh_token')).toBe(false);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('resolves contextual header titles for all main screens', () => {
    expect(resolveHeaderTitle('/')).toBe('Dashboard');
    expect(resolveHeaderTitle('/expenses')).toBe('Transactions');
    expect(resolveHeaderTitle('/wallets')).toBe('Wallets');
    expect(resolveHeaderTitle('/groups/123')).toBe('Groups');
    expect(resolveHeaderTitle('/reports')).toBe('Reports');
    expect(resolveHeaderTitle('/receipt-scanner')).toBe('Scanner');
    expect(resolveHeaderTitle('/notifications')).toBe('Notifications');
    expect(resolveHeaderTitle('/settings/data-management')).toBe('Export & Backup');
    expect(resolveHeaderTitle('/settings')).toBe('Profile');
  });
});
