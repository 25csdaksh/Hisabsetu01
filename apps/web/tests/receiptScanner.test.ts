import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from '../src/services/apiClient';
import { getApiOriginBase } from '../src/services/receiptApi';

describe('Receipt Scanner API Base URL Resolution', () => {
  it('appends /api/v1 when VITE_API_BASE_URL is a bare Render origin', () => {
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com/', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
  });

  it('does not duplicate /api/v1 when already present', () => {
    expect(resolveApiBaseUrl('https://hisabsetu-01.onrender.com/api/v1', true)).toBe(
      'https://hisabsetu-01.onrender.com/api/v1'
    );
  });

  it('derives clean origin base for signed attachment URLs', () => {
    expect(getApiOriginBase()).not.toMatch(/\/api\/v1$/);
  });
});
