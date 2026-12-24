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
import { ApiClientError, setAccessToken, setOnUnauthorized } from '@/services/apiClient';
import { authApi } from '@/services/authApi';
import { applyThemePreference } from '@/utils/theme';

interface AuthContextValue {
  user: UserDTO | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  connectionError: string | null;
  setSessionUser: (user: UserDTO, accessToken: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const clearAuth = useCallback(() => {
    setAccessToken(null);
    queryClient.clear();
    setUser(null);
    setConnectionError(null);
  }, [queryClient]);

  const refreshSession = useCallback(async () => {
    setConnectionError(null);
    const result = await authApi.refresh();
    if (result.status === 'ok') {
      try {
        const { user: currentUser } = await authApi.getMe();
        applyThemePreference(currentUser.theme);
        setUser(currentUser);
        setConnectionError(null);
      } catch (err) {
        if (err instanceof ApiClientError && (err.status === 0 || err.status >= 500)) {
          setConnectionError(err.message);
        } else {
          clearAuth();
        }
      }
      return;
    }

    if (result.status === 'network_error') {
      setConnectionError(result.message);
      return;
    }

    clearAuth();
  }, [clearAuth]);

  useEffect(() => {
    setOnUnauthorized(clearAuth);
    let active = true;
    (async () => {
      const result = await authApi.refresh();
      if (!active) return;

      if (result.status === 'ok') {
        try {
          const { user: currentUser } = await authApi.getMe();
          if (!active) return;
          applyThemePreference(currentUser.theme);
          setUser(currentUser);
          setConnectionError(null);
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiClientError && (err.status === 0 || err.status >= 500)) {
            setConnectionError(err.message);
          } else {
            clearAuth();
          }
        }
      } else if (result.status === 'network_error') {
        setConnectionError(result.message);
      } else {
        clearAuth();
      }

      if (active) setIsLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [clearAuth]);

  const setSessionUser = useCallback((nextUser: UserDTO, accessToken: string) => {
    setAccessToken(accessToken);
    applyThemePreference(nextUser.theme);
    setConnectionError(null);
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
      connectionError,
      setSessionUser,
      logout,
      logoutAll,
      refreshSession,
    }),
    [user, isLoading, connectionError, setSessionUser, logout, logoutAll, refreshSession]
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
