import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { UserDTO } from '@hisabsetu/shared';
import { setAccessToken, setOnUnauthorized } from '@/services/apiClient';
import { authApi } from '@/services/authApi';
import { applyThemePreference } from '@/utils/theme';

interface AuthContextValue {
  user: UserDTO | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  setSessionUser: (user: UserDTO, accessToken: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    setUser(null);
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const refreshed = await authApi.refresh();
      setAccessToken(refreshed.accessToken);
      const { user: currentUser } = await authApi.getMe();
      applyThemePreference(currentUser.theme);
      setUser(currentUser);
    } catch {
      clearAuth();
    }
  }, [clearAuth]);

  useEffect(() => {
    setOnUnauthorized(clearAuth);
    let active = true;
    (async () => {
      try {
        const refreshed = await authApi.refresh();
        if (!active) return;
        setAccessToken(refreshed.accessToken);
        const { user: currentUser } = await authApi.getMe();
        if (active) {
          applyThemePreference(currentUser.theme);
          setUser(currentUser);
        }
      } catch {
        if (active) clearAuth();
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [clearAuth]);

  const setSessionUser = useCallback((nextUser: UserDTO, accessToken: string) => {
    setAccessToken(accessToken);
    applyThemePreference(nextUser.theme);
    setUser(nextUser);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const logoutAll = useCallback(async () => {
    try {
      await authApi.logoutAll();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: Boolean(user),
      setSessionUser,
      logout,
      logoutAll,
      refreshSession,
    }),
    [user, isLoading, setSessionUser, logout, logoutAll, refreshSession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
