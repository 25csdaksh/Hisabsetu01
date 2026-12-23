import type { ApiResponse } from '@hisabsetu/shared';
import { secureStorage } from './secureStorage';

const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '') ?? 'http://localhost:5000/api/v1';

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
let onUnauthorizedCallback: (() => void) | null = null;

export function setMobileAccessToken(token: string | null) {
  accessToken = token;
}

export function setMobileOnUnauthorized(cb: () => void) {
  onUnauthorizedCallback = cb;
}

export class MobileApiError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function refreshTokens(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const storedRefresh = await secureStorage.getRefreshToken();
      if (!storedRefresh) {
        setMobileAccessToken(null);
        return null;
      }

      const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-client-type': 'mobile',
        },
        body: JSON.stringify({ refreshToken: storedRefresh }),
      });

      if (!res.ok) {
        await secureStorage.clearRefreshToken();
        setMobileAccessToken(null);
        return null;
      }

      const json = (await res.json()) as ApiResponse<{
        accessToken: string;
        refreshToken?: string;
      }>;

      if (json.success && json.data.accessToken) {
        setMobileAccessToken(json.data.accessToken);
        if (json.data.refreshToken) {
          await secureStorage.setRefreshToken(json.data.refreshToken);
        }
        return json.data.accessToken;
      }

      await secureStorage.clearRefreshToken();
      setMobileAccessToken(null);
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function mobileApiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers: customHeaders, ...rest } = options;

  const makeHeaders = (token: string | null): Record<string, string> => ({
    'Content-Type': 'application/json',
    'x-client-type': 'mobile',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...((customHeaders as Record<string, string> | undefined) ?? {}),
  });

  let response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: makeHeaders(accessToken),
  });

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/refresh')) {
    const newToken = await refreshTokens();
    if (newToken) {
      response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: makeHeaders(newToken),
      });
    } else if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  const json = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (!response.ok || !json || !json.success) {
    const err = json && !json.success ? json.error : null;
    throw new MobileApiError(
      response.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.message ?? `Request failed with status ${response.status}`
    );
  }

  return json.data;
}
