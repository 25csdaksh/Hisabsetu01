import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { useQueryClient } from '@tanstack/react-query';
import type { UserDTO } from '@hisabsetu/shared';
import {
  ApiClientError,
  SESSION_RESTORE_TIMEOUT_MS,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from '@/services/apiClient';
import { authApi } from '@/services/authApi';
import { unregisterNativePushDevice } from '@/services/nativePushService';
import { isNativeMobilePlatform, nativeTokenStorage } from '@/services/nativeTokenStorage';
import { applyThemePreference } from '@/utils/theme';

export type AuthStatus =
  | 'INITIALIZING'
  | 'RESTORING_SESSION'
  | 'AUTHENTICATED'
  | 'UNAUTHENTICATED'
  | 'CONNECTION_ERROR';

interface AuthContextValue {
  user: UserDTO | null;
  authStatus: AuthStatus;
  isLoading: boolean;
  isAuthenticated: boolean;
  connectionError: string | null;
  setSessionUser: (user: UserDTO, accessToken: string) => void;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function logAuthDiag(event: string, data?: Record<string, unknown>) {
  if (import.meta.env.DEV) {
    console.warn(`[HisabSetu Auth] ${event}`, data ?? {});
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDTO | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>('INITIALIZING');
  const [connectionError, setConnectionError] = useState<string | null>(null);

  const attemptIdRef = useRef(0);
  const isMountedRef = useRef(true);
  const inFlightRestoreRef = useRef<Promise<void> | null>(null);
  const authStatusRef = useRef<AuthStatus>('INITIALIZING');
  authStatusRef.current = authStatus;

  const clearAuth = useCallback(() => {
    attemptIdRef.current += 1;
    setAccessToken(null);
    void nativeTokenStorage.clearRefreshToken();
    queryClient.clear();
    if (!isMountedRef.current) return;
    setUser(null);
    setConnectionError(null);
    setAuthStatus('UNAUTHENTICATED');
  }, [queryClient]);

  const runSessionRestoration = useCallback(async (isRetry = false) => {
    if (inFlightRestoreRef.current) {
      return inFlightRestoreRef.current;
    }

    const attemptId = ++attemptIdRef.current;
    const restoreStartedAt = performance.now();
    const overallController = new AbortController();
    let timedOut = false;

    const overallTimeout = setTimeout(() => {
      timedOut = true;
      overallController.abort();
    }, SESSION_RESTORE_TIMEOUT_MS);

    if (isMountedRef.current) {
      setAuthStatus('RESTORING_SESSION');
      setConnectionError(null);
    }

    logAuthDiag(isRetry ? 'session_restore_retry_initiated' : 'session_restore_started', {
      attemptId,
      timeoutMs: SESSION_RESTORE_TIMEOUT_MS,
    });

    const promise = (async () => {
      try {
        const result = await authApi.refresh({
          timeoutMs: SESSION_RESTORE_TIMEOUT_MS,
          signal: overallController.signal,
        });

        if (!isMountedRef.current || attemptId !== attemptIdRef.current) {
          return;
        }

        if (result.status === 'ok') {
          const meStartedAt = performance.now();
          logAuthDiag('auth_me_started', { attemptId });

          try {
            const { user: currentUser } = await authApi.getMe({
              timeoutMs: SESSION_RESTORE_TIMEOUT_MS,
              signal: overallController.signal,
              skipAuthRefresh: true,
            });
            logAuthDiag('auth_me_completed', {
              attemptId,
              outcome: 'ok',
              durationMs: Math.round(performance.now() - meStartedAt),
            });

            if (!isMountedRef.current || attemptId !== attemptIdRef.current) {
              return;
            }

            applyThemePreference(currentUser.theme);
            setUser(currentUser);
            setConnectionError(null);
            setAuthStatus('AUTHENTICATED');
            logAuthDiag('session_restore_succeeded', {
              attemptId,
              durationMs: Math.round(performance.now() - restoreStartedAt),
            });
          } catch (err) {
            const code = err instanceof ApiClientError ? err.code : 'UNKNOWN_ERROR';
            const status = err instanceof ApiClientError ? err.status : 0;
            logAuthDiag('auth_me_completed', {
              attemptId,
              outcome: 'error',
              code,
              status,
              durationMs: Math.round(performance.now() - meStartedAt),
            });

            if (!isMountedRef.current || attemptId !== attemptIdRef.current) {
              return;
            }

            if (
              timedOut ||
              (err instanceof ApiClientError &&
                (err.status === 0 || err.status === 304 || err.status === 408 || err.status >= 500))
            ) {
              const msg = timedOut
                ? 'Session restoration timed out. Please check your connection and retry.'
                : err instanceof Error
                  ? err.message
                  : 'Unable to reach the server. Please retry.';
              if (timedOut) {
                logAuthDiag('session_restore_timed_out', {
                  attemptId,
                  durationMs: Math.round(performance.now() - restoreStartedAt),
                });
              }
              logAuthDiag('connection_recovery_initiated', { attemptId, code });
              setConnectionError(msg);
              setAuthStatus('CONNECTION_ERROR');
            } else {
              logAuthDiag('session_restore_failed', {
                attemptId,
                code,
                durationMs: Math.round(performance.now() - restoreStartedAt),
              });
              setAccessToken(null);
              queryClient.clear();
              setUser(null);
              setConnectionError(null);
              setAuthStatus('UNAUTHENTICATED');
            }
          }
          return;
        }

        if (result.status === 'network_error') {
          if (timedOut) {
            logAuthDiag('session_restore_timed_out', {
              attemptId,
              durationMs: Math.round(performance.now() - restoreStartedAt),
            });
          }
          logAuthDiag('connection_recovery_initiated', { attemptId, reason: 'refresh_network_error' });
          setConnectionError(
            timedOut
              ? 'Session restoration timed out. Please check your connection and retry.'
              : result.message
          );
          setAuthStatus('CONNECTION_ERROR');
          return;
        }

        // result.status === 'unauthenticated'
        logAuthDiag('session_restore_failed', {
          attemptId,
          code: 'UNAUTHENTICATED',
          durationMs: Math.round(performance.now() - restoreStartedAt),
        });
        setAccessToken(null);
        queryClient.clear();
        setUser(null);
        setConnectionError(null);
        setAuthStatus('UNAUTHENTICATED');
      } catch (err) {
        if (!isMountedRef.current || attemptId !== attemptIdRef.current) {
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to restore your session. Please retry.';
        logAuthDiag('connection_recovery_initiated', {
          attemptId,
          code: err instanceof ApiClientError ? err.code : 'UNEXPECTED_ERROR',
        });
        setConnectionError(msg);
        setAuthStatus('CONNECTION_ERROR');
      } finally {
        clearTimeout(overallTimeout);
        inFlightRestoreRef.current = null;
      }
    })();

    inFlightRestoreRef.current = promise;
    return promise;
  }, [queryClient]);

  useEffect(() => {
    isMountedRef.current = true;
    setOnUnauthorized(clearAuth);
    void runSessionRestoration(false);

    if (!isNativeMobilePlatform()) {
      return () => {
        isMountedRef.current = false;
      };
    }

    const stateListenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive || !isMountedRef.current) return;
      const status = authStatusRef.current;
      if (status === 'CONNECTION_ERROR') {
        void runSessionRestoration(true);
        return;
      }
      if (status === 'AUTHENTICATED' && !getAccessToken()) {
        void refreshAccessToken().then((res) => {
          if (res.status === 'unauthenticated' && isMountedRef.current) {
            clearAuth();
          }
        });
      }
    });

    return () => {
      isMountedRef.current = false;
      void stateListenerPromise.then((handle) => handle.remove());
    };
  }, [clearAuth, runSessionRestoration]);

  const refreshSession = useCallback(async () => {
    await runSessionRestoration(true);
  }, [runSessionRestoration]);

  const setSessionUser = useCallback((nextUser: UserDTO, accessToken: string) => {
    attemptIdRef.current += 1;
    inFlightRestoreRef.current = null;
    setAccessToken(accessToken);
    applyThemePreference(nextUser.theme);
    setConnectionError(null);
    setUser(nextUser);
    setAuthStatus('AUTHENTICATED');
  }, []);

  const logout = useCallback(async () => {
    try {
      await unregisterNativePushDevice();
      await authApi.logout();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const logoutAll = useCallback(async () => {
    try {
      await unregisterNativePushDevice();
      await authApi.logoutAll();
    } finally {
      clearAuth();
    }
  }, [clearAuth]);

  const isLoading = authStatus === 'INITIALIZING' || authStatus === 'RESTORING_SESSION';

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      authStatus,
      isLoading,
      isAuthenticated: authStatus === 'AUTHENTICATED' && Boolean(user),
      connectionError,
      setSessionUser,
      logout,
      logoutAll,
      refreshSession,
    }),
    [user, authStatus, isLoading, connectionError, setSessionUser, logout, logoutAll, refreshSession]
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
