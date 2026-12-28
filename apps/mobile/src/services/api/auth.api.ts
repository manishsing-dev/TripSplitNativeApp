import apiClient, { ApiError, ApiResponse } from './client';
import type { AxiosRequestConfig } from 'axios';
import { readRefreshResponse } from './refreshTokenContract';
import { IUser } from '../../types/user.types';

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

export interface Session {
  token: string;
  device: string;
  ip: string;
  lastActive: string;
}

export interface AuthResult {
  user?: IUser;
  tokens?: TokenPair;
  isNewUser: boolean;
  requires2FA?: boolean;
  pending2faToken?: string;
  usedBackupCode?: boolean;
  backupCodesRemaining?: number;
}

export interface TwoFactorStatusResult {
  enabled: boolean;
  enabledAt: string | null;
  backupCodesRemaining: number;
}

export interface TwoFactorSetupResult {
  otpauthUri: string;
  manualKey: string;
  issuer: string;
  accountEmail: string;
  qrCodeDataUrl: string;
}

export interface TwoFactorConfirmResult {
  user: IUser;
  backupCodes: string[];
}

export interface PasswordUpdateResult {
  user: IUser;
  tokens?: TokenPair;
}

export interface UserPreferences {
  defaultCurrency: string;
  language: string;
  theme: string;
  timezone: string;
  notifications: {
    push: boolean;
    email: boolean;
    sms: boolean;
    expenseAdded: boolean;
    settlementReminder: boolean;
    monthlyReport: boolean;
  };
  appearance: {
    themePreset: string;
    backgroundType: string;
    backgroundColor: string;
    backgroundImage: string;
    fontColor?: string | null;
    backgroundBlur: number;
    backgroundImagePosition: {
      x: number;
      y: number;
      scale: number;
    };
  };
}

export const authApi = {
  register: async (
    idToken: string,
    metadata?: any,
  ): Promise<ApiResponse<AuthResult>> => {
    return apiClient.post('/auth/register', { idToken, metadata });
  },

  login: async (idToken: string): Promise<ApiResponse<AuthResult>> => {
    return apiClient.post('/auth/login', { idToken });
  },

  forgotPassword: async (email: string): Promise<ApiResponse<void>> => {
    // /send-password-reset handles rate limiting + custom branded email in one shot
    return apiClient.post('/auth/send-password-reset', { email });
  },

  sendVerificationEmail: async (email: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/auth/send-verification-email', { email });
  },

  refreshToken: async (
    refreshToken: string,
  ): Promise<ApiResponse<TokenPair>> => {
    const response = await apiClient.post<ApiResponse<{ tokens: TokenPair }>>(
      '/auth/refresh-token',
      { refreshToken },
      {
        _skipSessionRecovery: true,
        _skipTransientRetry: true,
        timeout: 15000,
      } as AxiosRequestConfig,
    );
    const tokens = readRefreshResponse(response);
    if (!tokens)
      throw new ApiError(
        'Invalid session refresh response',
        502,
        'INVALID_REFRESH',
      );
    return { ...response, data: tokens };
  },

  logout: async (refreshToken: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/auth/logout', { refreshToken });
  },

  logoutAll: async (): Promise<ApiResponse<void>> => {
    return apiClient.post('/auth/logout-all');
  },

  getSessions: async (): Promise<ApiResponse<{ sessions: Session[] }>> => {
    return apiClient.get('/auth/sessions');
  },

  getProfile: async (
    startupReview = false,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return startupReview
      ? apiClient.get('/auth/me', {
          _skipSessionRecovery: true,
          _skipTransientRetry: true,
          _skipEtagCache: true,
          timeout: 20000,
        } as AxiosRequestConfig)
      : apiClient.get('/auth/me');
  },

  updateProfile: async (
    data: Partial<IUser>,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.patch('/auth/me', data);
  },

  switchActiveMode: async (
    activeMode: 'customer' | 'vendor',
  ): Promise<
    ApiResponse<{
      user: IUser;
      activeMode: 'customer' | 'vendor';
      roles: ('customer' | 'vendor' | 'admin')[];
    }>
  > => {
    return apiClient.put('/auth/me/active-mode', { activeMode });
  },

  setPassword: async (payload: {
    idToken: string;
    newPassword: string;
    signOutOtherDevices?: boolean;
  }): Promise<ApiResponse<PasswordUpdateResult>> => {
    return apiClient.post('/auth/me/password/set', payload);
  },

  changePassword: async (payload: {
    idToken: string;
    newPassword: string;
    signOutOtherDevices?: boolean;
  }): Promise<ApiResponse<PasswordUpdateResult>> => {
    return apiClient.post('/auth/me/password/change', payload);
  },

  verify2FALogin: async (payload: {
    pending2faToken: string;
    code: string;
    isBackupCode?: boolean;
  }): Promise<ApiResponse<AuthResult>> => {
    return apiClient.post('/auth/2fa/verify-login', payload);
  },

  get2FAStatus: async (): Promise<ApiResponse<TwoFactorStatusResult>> => {
    return apiClient.get('/auth/me/2fa/status');
  },

  setup2FA: async (): Promise<ApiResponse<TwoFactorSetupResult>> => {
    return apiClient.post('/auth/me/2fa/setup');
  },

  confirm2FA: async (payload: {
    code: string;
  }): Promise<ApiResponse<TwoFactorConfirmResult>> => {
    return apiClient.post('/auth/me/2fa/confirm', payload);
  },

  disable2FA: async (payload: {
    idToken: string;
    code: string;
    isBackupCode?: boolean;
  }): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.post('/auth/me/2fa/disable', payload);
  },

  regenerate2FABackupCodes: async (payload: {
    idToken: string;
    code: string;
  }): Promise<ApiResponse<TwoFactorConfirmResult>> => {
    return apiClient.post('/auth/me/2fa/backup-codes/regenerate', payload);
  },

  getPreferences: async (): Promise<
    ApiResponse<{ preferences: UserPreferences }>
  > => {
    return apiClient.get('/users/preferences');
  },

  updatePreferences: async (
    preferences: any,
  ): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.put('/users/preferences', preferences);
  },

  setUpiId: async (upiId: string): Promise<ApiResponse<{ user: IUser }>> => {
    return apiClient.put('/auth/me/upi', { upiId });
  },

  verifyUpi: async (): Promise<ApiResponse<{ upiVerified: boolean }>> => {
    return apiClient.post('/auth/me/upi/verify');
  },

  updateFcmToken: async (fcmToken: string): Promise<ApiResponse<void>> => {
    return apiClient.put('/auth/me/fcm-token', { fcmToken });
  },

  deleteAccount: async (): Promise<ApiResponse<void>> => {
    return apiClient.delete('/auth/me');
  },
};
