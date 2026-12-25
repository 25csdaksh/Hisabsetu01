import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onlineManager } from '@tanstack/react-query';
import {
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '../src/services/apiClient';
import { authApi } from '../src/services/authApi';
import {
  __setNativeTokenStorageForTesting,
  nativeTokenStorage,
  type SecureKeyValueAdapter,
} from '../src/services/nativeTokenStorage';
import {
  registerModalBackHandler,
  registerOverlayBackHandler,
  resolveBackButtonAction,
  getLatestModalHandler,
  getLatestOverlayHandler,
} from '../src/utils/backButtonHandler';

function createMemoryAdapter(): {
  adapter: SecureKeyValueAdapter;
  store: Map<string, string>;
} {
  const store = new Map<string, string>();
  return {
    store,
    adapter: {
      get: vi.fn(async (key: string) => store.get(key) ?? null),
      set: vi.fn(async (key: string, value: string) => {
        store.set(key, value);
        return true;
      }),
      remove: vi.fn(async (key: string) => {
        store.delete(key);
        return true;
      }),
    },
  };
}

describe('Phase 3 Native Mobile Integration', () => {
  beforeEach(() => {
    setAccessToken(null);
    vi.restoreAllMocks();
  });

  afterEach(() => {
    __setNativeTokenStorageForTesting(null);
  });

  describe('Native Token Storage Abstraction', () => {
    it('is a no-op on web platforms', async () => {
      const { adapter, store } = createMemoryAdapter();
      __setNativeTokenStorageForTesting({ isNative: () => false, adapter });

      expect(await nativeTokenStorage.setRefreshToken('secret-rt')).toBe(false);
      expect(await nativeTokenStorage.getRefreshToken()).toBeNull();
      expect(await nativeTokenStorage.clearRefreshToken()).toBe(false);
      expect(store.size).toBe(0);
    });

    it('stores, reads, and clears refresh tokens on native platforms', async () => {
      const { adapter, store } = createMemoryAdapter();
      __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

      expect(await nativeTokenStorage.setRefreshToken('rt-1')).toBe(true);
      expect(await nativeTokenStorage.getRefreshToken()).toBe('rt-1');
      expect(store.get('hisabsetu_refresh_token')).toBe('rt-1');

      expect(await nativeTokenStorage.clearRefreshToken()).toBe(true);
      expect(await nativeTokenStorage.getRefreshToken()).toBeNull();
    });

    it('handles secure storage errors safely without throwing', async () => {
      const failingAdapter: SecureKeyValueAdapter = {
        get: vi.fn().mockRejectedValue(new Error('Keystore locked')),
        set: vi.fn().mockRejectedValue(new Error('Keystore locked')),
        remove: vi.fn().mockRejectedValue(new Error('Keystore locked')),
      };
      __setNativeTokenStorageForTesting({ isNative: () => true, adapter: failingAdapter });

      await expect(nativeTokenStorage.getRefreshToken()).resolves.toBeNull();
      await expect(nativeTokenStorage.setRefreshToken('rt-1')).resolves.toBe(false);
      await expect(nativeTokenStorage.clearRefreshToken()).resolves.toBe(false);
    });
  });

  describe('Native Auth Flow, Rotation, Logout & Web Separation', () => {
    it('sends x-client-type: mobile on login and stores refreshToken securely', async () => {
      const { adapter, store } = createMemoryAdapter();
      __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: {
              user: { id: 'u1', email: 'a@b.com', fullName: 'Test', theme: 'light' },
              accessToken: 'at-1',
              expiresIn: 900,
              refreshToken: 'rt-initial',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      vi.stubGlobal('fetch', fetchMock);

      await authApi.login({ email: 'a@b.com', password: 'password123' });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['x-client-type']).toBe('mobile');
      expect(store.get('hisabsetu_refresh_token')).toBe('rt-initial');
    });

    it('rotates stored refreshToken when native refresh returns a new token', async () => {
      const { adapter, store } = createMemoryAdapter();
      store.set('hisabsetu_refresh_token', 'rt-old');
      __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            success: true,
            data: { accessToken: 'at-rotated', refreshToken: 'rt-new' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await refreshAccessToken();
      expect(res).toEqual({ status: 'ok', accessToken: 'at-rotated' });
      expect(getAccessToken()).toBe('at-rotated');
      expect(store.get('hisabsetu_refresh_token')).toBe('rt-new');

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['x-client-type']).toBe('mobile');
      expect(JSON.parse(init.body as string)).toEqual({ refreshToken: 'rt-old' });
    });

    it('revokes refresh token on native logout and clears secure storage even on failure', async () => {
      const { adapter, store } = createMemoryAdapter();
      store.set('hisabsetu_refresh_token', 'rt-active');
      __setNativeTokenStorageForTesting({ isNative: () => true, adapter });

      const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
      vi.stubGlobal('fetch', fetchMock);

      await expect(authApi.logout()).rejects.toThrow();
      expect(store.has('hisabsetu_refresh_token')).toBe(false);

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect(JSON.parse(init.body as string)).toEqual({ refreshToken: 'rt-active' });
    });

    it('keeps web auth strictly cookie-based without mobile headers or body tokens', async () => {
      const { adapter } = createMemoryAdapter();
      __setNativeTokenStorageForTesting({ isNative: () => false, adapter });

      const fetchMock = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({ success: true, data: { accessToken: 'web-at' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      );
      vi.stubGlobal('fetch', fetchMock);

      const res = await refreshAccessToken();
      expect(res).toEqual({ status: 'ok', accessToken: 'web-at' });

      const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
      expect((init.headers as Record<string, string>)['x-client-type']).toBeUndefined();
      expect(init.body).toBeUndefined();
      expect(init.credentials).toBe('include');
    });
  });

  describe('Network State & Back-Button Priority', () => {
    it('tracks React Query onlineManager transitions cleanly', () => {
      onlineManager.setOnline(false);
      expect(onlineManager.isOnline()).toBe(false);
      onlineManager.setOnline(true);
      expect(onlineManager.isOnline()).toBe(true);
    });

    it('resolves Android back button in strict priority order', () => {
      expect(
        resolveBackButtonAction({
          hasActiveModal: true,
          hasActiveOverlay: true,
          pathname: '/expenses',
          canGoBack: true,
        })
      ).toBe('close_modal');

      expect(
        resolveBackButtonAction({
          hasActiveModal: false,
          hasActiveOverlay: true,
          pathname: '/expenses',
          canGoBack: true,
        })
      ).toBe('close_overlay');

      expect(
        resolveBackButtonAction({
          hasActiveModal: false,
          hasActiveOverlay: false,
          pathname: '/expenses',
          canGoBack: true,
        })
      ).toBe('navigate_back');

      expect(
        resolveBackButtonAction({
          hasActiveModal: false,
          hasActiveOverlay: false,
          pathname: '/',
          canGoBack: true,
        })
      ).toBe('exit_app');
    });

    it('registers and unregisters modal and overlay handlers', () => {
      const modalFn = vi.fn();
      const overlayFn = vi.fn();
      const unsubModal = registerModalBackHandler(modalFn);
      const unsubOverlay = registerOverlayBackHandler(overlayFn);

      expect(getLatestModalHandler()).toBe(modalFn);
      expect(getLatestOverlayHandler()).toBe(overlayFn);

      unsubModal();
      unsubOverlay();
      expect(getLatestModalHandler()).toBeNull();
      expect(getLatestOverlayHandler()).toBeNull();
    });
  });
});
