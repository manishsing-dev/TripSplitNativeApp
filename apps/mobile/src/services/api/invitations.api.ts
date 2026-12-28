// services/api/invitations.api.ts

import apiClient, { ApiResponse } from './client';

export const invitationsApi = {
  getPending: async (): Promise<ApiResponse<{ invitations: any[] }>> =>
    apiClient.get('/invitations/pending'),

  send: async (
    tripIdOrPayload:
      | string
      | { tripId: string; toUserId?: string; email?: string; message?: string },
    toUserId?: string,
    message?: string,
    email?: string,
  ): Promise<ApiResponse<{ invitation: any }>> => {
    if (typeof tripIdOrPayload === 'object') {
      return apiClient.post('/invitations/send', tripIdOrPayload);
    }
    return apiClient.post('/invitations/send', {
      tripId: tripIdOrPayload,
      toUserId,
      message,
      email,
    });
  },

  getById: async (
    invitationId: string,
  ): Promise<ApiResponse<{ invitation: any }>> =>
    apiClient.get(`/invitations/${invitationId}`),

  accept: async (
    invitationId: string,
    expectedUpdatedAt?: string,
  ): Promise<
    ApiResponse<{ tripId?: string; trip?: { _id?: string; id?: string } }>
  > =>
    apiClient.post(`/invitations/${invitationId}/accept`, {
      expectedUpdatedAt,
    }),

  decline: async (
    invitationId: string,
    expectedUpdatedAt?: string,
  ): Promise<ApiResponse<void>> =>
    apiClient.post(`/invitations/${invitationId}/decline`, {
      expectedUpdatedAt,
    }),

  getSent: async (): Promise<ApiResponse<{ invitations: any[] }>> => {
    return apiClient.get('/invitations/sent');
  },

  cancel: async (
    invitationId: string,
    expectedUpdatedAt?: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.post(`/invitations/${invitationId}/cancel`, {
      expectedUpdatedAt,
    });
  },
};
