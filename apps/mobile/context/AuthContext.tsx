import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { UserDTO } from '@hisabsetu/shared';
import { setMobileAccessToken, setMobileOnUnauthorized } from '@/services/apiClient';
import { mobileAuthApi } from '@/services/authApi';
import { secureStorage } from '@/services/secureStorage';

interface MobileAuthContextValue {
  user: UserDTO | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  signInWithTokens: (user: UserDTO, accessToken: string, refreshToken?: string) => Promise<void>;
  logout: () => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

export function MobileAuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSession = useCallback(async () => {
    setMobileAccessToken(null);
    await secureStorage.clearRefreshToken();
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  useEffect(() => {
    setMobileOnUnauthorized(() => {
      void clearSession();
    });

    let active = true;
    (async () => {
      try {
        const storedRefresh = await secureStorage.getRefreshToken();
        if (!storedRefresh) {
          if (active) setIsLoading(false);
          return;
        }
        const refreshed = await mobileAuthApi.refresh(storedRefresh);
        if (!active) return;
        setMobileAccessToken(refreshed.accessToken);
        if (refreshed.refreshToken) {
          await secureStorage.setRefreshToken(refreshed.refreshToken);
        }
        const { user: me } = await mobileAuthApi.getMe();
        if (active) setUser(me);
      } catch {
        if (active) await clearSession();
      } finally {
        if (active) setIsLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [clearSession]);

  const signInWithTokens = useCallback(
    async (nextUser: UserDTO, accessToken: string, refreshToken?: string) => {
      setMobileAccessToken(accessToken);
      if (refreshToken) {
        await secureStorage.setRefreshToken(refreshToken);
      }
      setUser(nextUser);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      const token = await secureStorage.getRefreshToken();
      await mobileAuthApi.logout(token);
    } catch {
      // Ignore network errors during logout cleanup
    } finally {
      await clearSession();
    }
  }, [clearSession]);

  const value = useMemo<MobileAuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      signInWithTokens,
      logout,
    }),
    [user, isLoading, signInWithTokens, logout]
  );

  return <MobileAuthContext.Provider value={value}>{children}</MobileAuthContext.Provider>;
}

export function useMobileAuth() {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) throw new Error('useMobileAuth must be used inside MobileAuthProvider');
  return ctx;
}
