import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiRequest,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
  setOnUnauthorized,
} from '../src/services/apiClient';

describe('Web API Client Session Restoration & Single-Flight Refresh', () => {
  beforeEach(() => {
    setAccessToken(null);
    setOnUnauthorized(() => undefined);
    vi.restoreAllMocks();
  });

  it('shares a single /auth/refresh fetch across concurrent callers', async () => {
    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal('fetch', fetchMock);

    const p1 = refreshAccessToken();
    const p2 = refreshAccessToken();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(
      new Response(JSON.stringify({ success: true, data: { accessToken: 'new-token-123' } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual({ status: 'ok', accessToken: 'new-token-123' });
    expect(r2).toEqual({ status: 'ok', accessToken: 'new-token-123' });
    expect(getAccessToken()).toBe('new-token-123');
  });

  it('returns unauthenticated on 401/403 without throwing or looping', async () => {
    setAccessToken('stale-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ success: false }), {
          status: 401,
          headers: { 'Content-Type': 'application/json' },
        })
      )
    );

    const res = await refreshAccessToken();
    expect(res).toEqual({ status: 'unauthenticated' });
    expect(getAccessToken()).toBeNull();
  });

  it('returns network_error on 502/503 without destroying session state', async () => {
    setAccessToken('existing-token');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response('Bad Gateway', { status: 503 }))
    );

    const res = await refreshAccessToken();
    expect(res.status).toBe('network_error');
    expect(getAccessToken()).toBe('existing-token');
  });

  it('aborts and returns network_error when restoration exceeds bounded timeout', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: RequestInfo | URL, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
          })
      )
    );

    const res = await refreshAccessToken({ timeoutMs: 25 });
    expect(res.status).toBe('network_error');
    if (res.status === 'network_error') {
      expect(res.message).toMatch(/timed out/i);
    }
  });

  it('does not trigger refresh loop when skipAuthRefresh is true', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ success: false, error: { code: 'UNAUTHORIZED', message: 'Expired' } }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    );
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiRequest('/auth/me', { skipAuthRefresh: true })).rejects.toBeInstanceOf(
      ApiClientError
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('retries concurrent 401 API requests using one shared refresh call', async () => {
    setAccessToken('expired-token');
    const onUnauth = vi.fn();
    setOnUnauthorized(onUnauth);

    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCalls += 1;
        await new Promise((r) => setTimeout(r, 15));
        return new Response(
          JSON.stringify({ success: true, data: { accessToken: 'fresh-token' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }

      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === 'Bearer fresh-token') {
        return new Response(JSON.stringify({ success: true, data: { ok: true } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      return new Response(JSON.stringify({ success: false }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const [a, b] = await Promise.all([
      apiRequest<{ ok: boolean }>('/wallets'),
      apiRequest<{ ok: boolean }>('/expenses'),
    ]);

    expect(a).toEqual({ ok: true });
    expect(b).toEqual({ ok: true });
    expect(refreshCalls).toBe(1);
    expect(onUnauth).not.toHaveBeenCalled();
  });

  it('retries with cache: no-store when receiving an unexpected 304 and returns valid user data', async () => {
    setAccessToken('valid-token');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 304 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ success: true, data: { user: { id: 'u1' } } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
    vi.stubGlobal('fetch', fetchMock);

    const res = await apiRequest<{ user: { id: string } }>('/auth/me');
    expect(res.user.id).toBe('u1');
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ cache: 'no-store' });
  });

  it('throws recoverable 502 UNEXPECTED_304 instead of 401 when 304 persists', async () => {
    setAccessToken('valid-token');
    const onUnauth = vi.fn();
    setOnUnauthorized(onUnauth);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 304 })));

    await expect(apiRequest('/auth/me')).rejects.toMatchObject({
      status: 502,
      code: 'UNEXPECTED_304',
    });
    expect(onUnauth).not.toHaveBeenCalled();
  });
});
