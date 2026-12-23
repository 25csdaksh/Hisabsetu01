import type { ApiResponse } from '@hisabsetu/shared';

const REQUEST_TIMEOUT_MS = 15_000;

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

let accessToken: string | null = null;
let refreshPromise: Promise<string | null> | null = null;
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

async function fetchWithTimeout(input: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        408,
        'REQUEST_TIMEOUT',
        'Request timed out. The server took too long to respond. Please try again.'
      );
    }
    throw new ApiClientError(
      0,
      'NETWORK_ERROR',
      'Unable to connect to the server. Please check your connection and try again.'
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const res = await fetchWithTimeout(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        setAccessToken(null);
        return null;
      }
      const json = (await res.json()) as ApiResponse<{ accessToken: string }>;
      if (json.success && json.data.accessToken) {
        setAccessToken(json.data.accessToken);
        return json.data.accessToken;
      }
      setAccessToken(null);
      return null;
    } catch {
      setAccessToken(null);
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRefresh?: boolean } = {}
): Promise<T> {
  const { skipAuthRefresh, headers: customHeaders, ...rest } = options;

  const makeHeaders = (token: string | null): HeadersInit => ({
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(customHeaders ?? {}),
  });

  let response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: makeHeaders(accessToken),
  });

  if (response.status === 401 && !skipAuthRefresh && !path.startsWith('/auth/refresh')) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      response = await fetchWithTimeout(`${API_BASE_URL}${path}`, {
        ...rest,
        credentials: 'include',
        headers: makeHeaders(newToken),
      });
    } else if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  const json = (await response.json().catch(() => null)) as ApiResponse<T> | null;
  if (!response.ok || !json || !json.success) {
    const err = json && !json.success ? json.error : null;
    const safeMessage =
      response.status === 503
        ? 'Service is temporarily unavailable. Please try again in a moment.'
        : (err?.message ?? `Request failed with status ${response.status}`);
    throw new ApiClientError(
      response.status,
      err?.code ?? 'REQUEST_FAILED',
      safeMessage,
      err?.details
    );
  }

  return json.data;
}
