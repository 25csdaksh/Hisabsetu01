import type { ApiResponse } from '@hisabsetu/shared';
import { isNativeMobilePlatform, nativeTokenStorage } from './nativeTokenStorage';

const REQUEST_TIMEOUT_MS = 45_000;
export const SESSION_RESTORE_TIMEOUT_MS = 10_000;

function logAuthClientDiag(event: string, data?: Record<string, unknown>) {
  if (import.meta.env.DEV) {
    console.warn(`[HisabSetu Auth] ${event}`, data ?? {});
  }
}

export function resolveApiBaseUrl(
  rawEnvUrl = import.meta.env.VITE_API_BASE_URL,
  isProd = import.meta.env.PROD
): string {
  const trimmed = rawEnvUrl?.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return isProd ? '/api/v1' : 'http://localhost:5000/api/v1';
  }
  if (trimmed.endsWith('/api/v1')) {
    return trimmed;
  }
  return `${trimmed}/api/v1`;
}

export const API_BASE_URL = resolveApiBaseUrl();

export type RefreshResult =
  | { status: 'ok'; accessToken: string }
  | { status: 'unauthenticated' }
  | { status: 'network_error'; message: string };

let accessToken: string | null = null;
let refreshPromise: Promise<RefreshResult> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function setOnUnauthorized(cb: () => void) {
  onUnauthorizedCallback = cb;
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function fetchWithTimeout(
  input: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new ApiClientError(
          408,
          'REQUEST_TIMEOUT',
          'Request timed out. The server took too long to respond. Please try again.'
        );
      }
      throw new ApiClientError(499, 'REQUEST_ABORTED', 'Request was cancelled.');
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to connect to the server. Please check your connection and try again.'
    );
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

/**
 * Single-flight refresh shared by AuthContext startup and 401 request retries.
 * Prevents React StrictMode / concurrent requests from triggering token-reuse revocation,
 * and distinguishes temporary network outages from real 401/403 session revocation.
 */
export async function refreshAccessToken(options?: {
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<RefreshResult> {
  if (refreshPromise) return refreshPromise;

  const startedAt = performance.now();
  logAuthClientDiag('refresh_request_started');

  refreshPromise = (async (): Promise<RefreshResult> => {
    try {
      const isNative = isNativeMobilePlatform();
      const storedRefreshToken = isNative ? await nativeTokenStorage.getRefreshToken() : null;

      if (isNative && !storedRefreshToken) {
        setAccessToken(null);
        logAuthClientDiag('refresh_request_completed', { outcome: 'unauthenticated', reason: 'no_native_token' });
        return { status: 'unauthenticated' };
      }

      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (isNative) {
        headers['x-client-type'] = 'mobile';
      }

      const res = await fetchWithTimeout(
        `${API_BASE_URL}/auth/refresh`,
        {
          method: 'POST',
          credentials: 'include',
          headers,
          ...(isNative ? { body: JSON.stringify({ refreshToken: storedRefreshToken }) } : {}),
          signal: options?.signal,
        },
        options?.timeoutMs ?? SESSION_RESTORE_TIMEOUT_MS
      );

      const durationMs = Math.round(performance.now() - startedAt);

      if (res.status === 401 || res.status === 403) {
        setAccessToken(null);
        if (isNative) {
          await nativeTokenStorage.clearRefreshToken();
        }
        logAuthClientDiag('refresh_request_completed', { status: res.status, outcome: 'unauthenticated', durationMs });
        return { status: 'unauthenticated' };
      }

      if (res.status >= 500) {
        logAuthClientDiag('refresh_request_completed', { status: res.status, outcome: 'server_unavailable', durationMs });
        return {
          status: 'network_error',
          message: 'Server is temporarily unavailable. Please retry in a moment.',
        };
      }

      const json = (await res.json().catch(() => null)) as ApiResponse<{
        accessToken: string;
        refreshToken?: string;
      }> | null;

      if (res.ok && json?.success && json.data.accessToken) {
        setAccessToken(json.data.accessToken);
        if (isNative && json.data.refreshToken) {
          await nativeTokenStorage.setRefreshToken(json.data.refreshToken);
        }
        logAuthClientDiag('refresh_request_completed', { status: res.status, outcome: 'ok', durationMs });
        return { status: 'ok', accessToken: json.data.accessToken };
      }

      setAccessToken(null);
      if (isNative) {
        await nativeTokenStorage.clearRefreshToken();
      }
      logAuthClientDiag('refresh_request_completed', { status: res.status, outcome: 'unauthenticated', durationMs });
      return { status: 'unauthenticated' };
    } catch (err) {
      const durationMs = Math.round(performance.now() - startedAt);
      const code = err instanceof ApiClientError ? err.code : 'NETWORK_ERROR';
      logAuthClientDiag('refresh_request_completed', { outcome: 'network_error', code, durationMs });
      return {
        status: 'network_error',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to reach the server. Your session will resume once connected.',
      };
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean; timeoutMs?: number } = {}
): Promise<T> {
  const { skipAuthRefresh, timeoutMs, headers: customHeaders, ...rest } = options;

  const makeHeaders = (token: string | null): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(isNativeMobilePlatform() ? { 'x-client-type': 'mobile' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(customHeaders ?? {}),
  });

  let response = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      ...rest,
      credentials: 'include',
      headers: makeHeaders(accessToken),
    },
    timeoutMs
  );

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/refresh')) {
    const refreshResult = await refreshAccessToken();
    if (refreshResult.status === 'ok') {
      response = await fetchWithTimeout(
        `${API_BASE_URL}${path}`,
        {
          ...rest,
          credentials: 'include',
          headers: makeHeaders(refreshResult.accessToken),
        },
        timeoutMs
      );
    } else if (refreshResult.status === 'unauthenticated') {
      if (onUnauthorizedCallback) {
        onUnauthorizedCallback();
      }
    } else {
      throw new ApiClientError(503, 'SERVER_UNAVAILABLE', refreshResult.message);
    }
  }

  if (response.status === 304) {
    // Retry once bypassing browser conditional cache in case an intermediary/cache returned 304
    response = await fetchWithTimeout(
      `${API_BASE_URL}${path}`,
      {
        ...rest,
        cache: 'no-store',
        credentials: 'include',
        headers: {
          ...makeHeaders(accessToken),
          'Cache-Control': 'no-store',
          Pragma: 'no-cache',
        },
      },
      timeoutMs
    );
    if (response.status === 304) {
      throw new ApiClientError(
        502,
        'UNEXPECTED_304',
        'Server returned a cached 304 response without data. Please retry.'
      );
    }
  }

  const json = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (!response.ok || !json || !json.success) {
    const err = json && !json.success ? json.error : null;
    let safeMessage = err?.message ?? `Request failed with status ${response.status}`;
    if (response.status === 502 || response.status === 503) {
      safeMessage = 'Service is temporarily unavailable. Please try again in a moment.';
    } else if (response.status === 429 && !err?.message) {
      safeMessage = 'Too many requests. Please wait a moment and try again.';
    }
    throw new ApiClientError(
      response.status,
      err?.code ?? 'REQUEST_FAILED',
      safeMessage,
      err?.details
    );
  }

  return json.data;
}
