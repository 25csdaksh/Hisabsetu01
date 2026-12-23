import type { UserDTO } from '@hisabsetu/shared';
import { mobileApiRequest } from './apiClient';

export interface MobileLoginResponse {
  user: UserDTO;
  accessToken: string;
  refreshToken?: string;
  expiresIn: number;
}

export const mobileAuthApi = {
  register(payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword?: string;
    preferredCurrency?: string;
  }) {
    return mobileApiRequest<{ user: UserDTO; verificationEmailSent: boolean }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  verifyEmail(payload: { email: string; otp: string }) {
    return mobileApiRequest<{ verified: boolean }>('/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  resendVerification(payload: { email: string }) {
    return mobileApiRequest<{ sent: boolean }>('/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  login(payload: { email: string; password: string }) {
    return mobileApiRequest<MobileLoginResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  refresh(refreshToken: string) {
    return mobileApiRequest<{ accessToken: string; refreshToken?: string; expiresIn: number }>(
      '/auth/refresh',
      {
        method: 'POST',
        body: JSON.stringify({ refreshToken }),
        skipAuthRefresh: true,
      }
    );
  },

  logout(refreshToken?: string | null) {
    return mobileApiRequest<Record<string, never>>('/auth/logout', {
      method: 'POST',
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      skipAuthRefresh: true,
    });
  },

  forgotPassword(payload: { email: string }) {
    return mobileApiRequest<Record<string, never>>('/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  resetPassword(payload: { token: string; password: string; confirmPassword?: string }) {
    return mobileApiRequest<{ reset: boolean }>('/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
      skipAuthRefresh: true,
    });
  },

  getMe() {
    return mobileApiRequest<{ user: UserDTO }>('/auth/me');
  },
};
