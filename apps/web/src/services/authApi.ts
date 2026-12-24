import type { SessionDTO, UserDTO } from '@hisabsetu/shared';
import { apiRequest, refreshAccessToken, type RefreshResult } from './apiClient';

export interface LoginResponseData {
  user: UserDTO;
  accessToken: string;
  expiresIn: number;
}

export interface RegisterResponseData {
  user: UserDTO;
  verificationEmailSent: boolean;
}

export const authApi = {
  register(payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword?: string;
    preferredCurrency?: string;
  }) {
    return apiRequest<RegisterResponseData>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  verifyEmail(payload: { email: string; otp: string }) {
    return apiRequest<{ verified: boolean }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  resendVerification(payload: { email: string }) {
    return apiRequest<{ sent: boolean }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  login(payload: { email: string; password: string; rememberDevice?: boolean }) {
    return apiRequest<LoginResponseData>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  refresh(options?: { timeoutMs?: number; signal?: AbortSignal }): Promise<RefreshResult> {
    return refreshAccessToken(options);
  },

  logout() {
    return apiRequest<Record<string, never>>('/auth/logout', {
      method: 'POST',
      skipAuthRefresh: true,
    });
  },

  logoutAll() {
    return apiRequest<{ revokedCount: number }>('/auth/logout-all', {
      method: 'POST',
    });
  },

  forgotPassword(payload: { email: string }) {
    return apiRequest<Record<string, never>>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  resetPassword(payload: { token: string; password: string; confirmPassword?: string }) {
    return apiRequest<{ reset: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  getMe(options?: { timeoutMs?: number; signal?: AbortSignal; skipAuthRefresh?: boolean }) {
    return apiRequest<{ user: UserDTO }>('/auth/me', {
      ...options,
      cache: 'no-store',
    });
  },

  getSessions() {
    return apiRequest<{ sessions: SessionDTO[] }>('/auth/sessions');
  },

  revokeSession(sessionId: string) {
    return apiRequest<Record<string, never>>(`/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  },
};
