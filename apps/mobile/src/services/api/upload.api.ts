import apiClient, { ApiResponse } from './client';
import { Platform } from 'react-native';

export const uploadApi = {
  uploadReceipt: async (
    imageUri: string,
    tripId?: string,
    expenseId?: string,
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
    const filename = `receipt-${Date.now()}.${ext}`;

    if (Platform.OS === 'web') {
      const res = await fetch(imageUri);
      const blob = await res.blob();
      formData.append('receipt', blob, filename);
    } else {
      const cleanUri =
        Platform.OS === 'android' &&
        !imageUri.startsWith('file://') &&
        !imageUri.startsWith('content://')
          ? `file://${imageUri}`
          : imageUri;
      formData.append('receipt', {
        uri: cleanUri,
        type: mimeType,
        name: filename,
      } as any);
    }

    if (tripId) formData.append('tripId', tripId);
    if (expenseId) formData.append('expenseId', expenseId);

    return apiClient.upload('/receipts/upload', formData, onProgress);
  },

  getReceipts: async (params?: any): Promise<ApiResponse<any>> => {
    return apiClient.get('/receipts', { params });
  },

  getTripReceipts: async (
    tripId: string,
    params?: { page?: number; limit?: number; view?: 'summary' | 'full' },
  ): Promise<ApiResponse<any>> => {
    return apiClient.get(`/receipts/trip/${tripId}`, { params });
  },

  getReceipt: async (receiptId: string): Promise<ApiResponse<any>> => {
    return apiClient.get(`/receipts/${receiptId}`);
  },

  deleteReceipt: async (receiptId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/receipts/${receiptId}`);
  },

  reprocessReceipt: async (receiptId: string): Promise<ApiResponse<any>> => {
    return apiClient.post(`/receipts/${receiptId}/reprocess`);
  },

  convertToExpense: async (
    receiptId: string,
    tripId: string,
  ): Promise<ApiResponse<any>> => {
    return apiClient.post(`/receipts/${receiptId}/convert`, { tripId });
  },

  updateReceipt: async (
    receiptId: string,
    data: {
      ocrData?: Record<string, any>;
      status?: string;
      message?: string;
    },
  ): Promise<ApiResponse<any>> => {
    return apiClient.put(`/receipts/${receiptId}`, data);
  },

  validateReceiptExpense: async (data: {
    tripId: string;
    amountMinor?: number;
    totalMinor?: number;
    currency?: string;
    splits?: { userId: string; amountMinor?: number; amountLocal?: number }[];
    receiptHash?: string;
  }): Promise<ApiResponse<any>> => {
    return apiClient.post('/receipts/validate', data);
  },
};
