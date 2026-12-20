import apiClient, { ApiResponse, PaginatedResponse } from './client';
import { Platform } from 'react-native';

export interface IUserConsentState {
  essential: true;
  location: boolean;
  camera: boolean;
  contacts: boolean;
  marketing: boolean;
  analytics: boolean;
  hasRecordedDecision: boolean;
  source: 'default' | 'banner' | 'settings';
  storage?: 'neondb' | 'mongodb_fallback';
  updatedAt: string | null;
}

export interface IUpdateUserConsentPayload {
  location?: boolean;
  camera?: boolean;
  contacts?: boolean;
  marketing?: boolean;
  analytics?: boolean;
  source?: 'banner' | 'settings';
}

export const usersApi = {
  searchUsers: async (
    query: string,
    page = 1,
    limit = 10,
    signal?: AbortSignal,
  ): Promise<ApiResponse<PaginatedResponse<any>>> => {
    return apiClient.get('/users/search', {
      params: { query, page, limit },
      ...(signal ? { signal } : {}),
    });
  },
  updateBankingDetails: async (data: {
    upiId?: string;
    bankAccount?: any;
  }): Promise<ApiResponse<any>> => {
    return apiClient.put('/users/banking', data);
  },
  getLinkedAccounts: async (): Promise<ApiResponse<any>> => {
    return apiClient.get('/users/linked-accounts');
  },
  getPreferences: async (): Promise<ApiResponse<any>> => {
    return apiClient.get('/users/preferences');
  },
  updatePreferences: async (data: any): Promise<ApiResponse<any>> => {
    return apiClient.put('/users/preferences', data);
  },
  deactivateAccount: async (reason?: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/deactivate', { reason });
  },
  deleteAccount: async (): Promise<ApiResponse<void>> => {
    return apiClient.delete('/users/account');
  },
  uploadProfilePicture: async (
    imageUri: string,
    onProgress?: (progress: number) => void,
  ): Promise<ApiResponse<any>> => {
    const formData = new FormData();
    const extensionMatch = imageUri.match(/\.([a-zA-Z0-9]+)(\?.*)?$/);
    const rawExt = (
      extensionMatch ? extensionMatch[1].toLowerCase() : 'jpg'
    ).replace('jpeg', 'jpg');
    const ext = ['png', 'jpg', 'webp', 'heic'].includes(rawExt)
      ? rawExt
      : 'jpg';
    const mimeType =
      ext === 'png'
        ? 'image/png'
        : ext === 'webp'
          ? 'image/webp'
          : ext === 'heic'
            ? 'image/heic'
            : 'image/jpeg';
    const filename = `profile-${Date.now()}.${ext}`;

    if (Platform.OS === 'web') {
      const res = await fetch(imageUri);
      const blob = await res.blob();
      formData.append('profilePicture', blob, filename);
    } else {
      const cleanUri =
        Platform.OS === 'android' &&
        !imageUri.startsWith('file://') &&
        !imageUri.startsWith('content://')
          ? `file://${imageUri}`
          : imageUri;
      formData.append('profilePicture', {
        uri: cleanUri,
        type: mimeType,
        name: filename,
      } as any);
    }

    return apiClient.upload('/users/profile-picture', formData, onProgress);
  },
  registerFCMToken: async (token: string): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/fcm-token', { token });
  },
  reactivateAccount: async (): Promise<ApiResponse<void>> => {
    return apiClient.post('/users/reactivate');
  },
  getStats: async (): Promise<ApiResponse<any>> => {
    return apiClient.get('/users/stats');
  },
  getPublicProfile: async (userId: string): Promise<ApiResponse<any>> => {
    if (!userId || userId === 'undefined' || userId === 'null') {
      throw new Error('Valid userId is required to get public profile');
    }
    return apiClient.get(`/users/${userId}`);
  },
  upgradeRole: async (
    userId: string,
    data: { role: string },
  ): Promise<ApiResponse<any>> => {
    if (!userId || userId === 'undefined' || userId === 'null') {
      throw new Error('Valid userId is required to upgrade role');
    }
    return apiClient.put(`/users/${userId}/role`, data);
  },
  getProfile: async (): Promise<ApiResponse<any>> => {
    return apiClient.get('/users/profile');
  },
  updateProfile: async (data: any): Promise<ApiResponse<any>> => {
    return apiClient.put('/users/profile', data);
  },
  getConsent: async (): Promise<
    ApiResponse<{ consent: IUserConsentState }>
  > => {
    return apiClient.get('/users/consent');
  },
  updateConsent: async (
    payload: IUpdateUserConsentPayload,
  ): Promise<ApiResponse<{ consent: IUserConsentState }>> => {
    return apiClient.put('/users/consent', payload);
  },
  exportMyData: async (): Promise<
    ApiResponse<{ archive: Record<string, unknown> }>
  > => {
    return apiClient.get('/users/export-data');
  },
};
