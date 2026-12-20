import apiClient, { ApiResponse } from './client';

export const friendsApi = {
  sendRequest: (toUserId: string, message?: string) => {
    if (!toUserId || toUserId === 'undefined')
      throw new Error('toUserId is required');
    return apiClient.post('/friends/request', { toUserId, message });
  },

  acceptRequest: (requestId: string) => {
    if (!requestId || requestId === 'undefined')
      throw new Error('requestId is required');
    return apiClient.post(`/friends/request/${requestId}/accept`);
  },

  declineRequest: (requestId: string) => {
    if (!requestId || requestId === 'undefined')
      throw new Error('requestId is required');
    return apiClient.post(`/friends/request/${requestId}/decline`);
  },

  removeFriend: (friendUserId: string) => {
    if (!friendUserId || friendUserId === 'undefined')
      throw new Error('friendUserId is required');
    return apiClient.delete(`/friends/${friendUserId}`);
  },

  getFriends: (search?: string) =>
    apiClient.get('/friends', { params: { search } }),

  getPendingRequests: () => apiClient.get('/friends/requests'),

  searchUsers: (query: string, signal?: AbortSignal) =>
    apiClient.get('/friends/search', {
      params: { query },
      ...(signal ? { signal } : {}),
    }),

  getSuggestions: () => apiClient.get('/friends/suggestions'),

  checkFriendship: (friendUserId: string) => {
    if (!friendUserId || friendUserId === 'undefined')
      throw new Error('friendUserId is required');
    return apiClient.get(`/friends/check/${friendUserId}`);
  },

  getFriendDetails: (friendUserId: string) => {
    if (!friendUserId || friendUserId === 'undefined')
      throw new Error('friendUserId is required');
    return apiClient.get(`/friends/${friendUserId}/details`);
  },

  blockFriend: (friendUserId: string) => {
    if (!friendUserId || friendUserId === 'undefined')
      throw new Error('friendUserId is required');
    return apiClient.post(`/friends/${friendUserId}/block`);
  },

  muteFriend: (friendUserId: string) => {
    if (!friendUserId || friendUserId === 'undefined')
      throw new Error('friendUserId is required');
    return apiClient.post(`/friends/${friendUserId}/mute`);
  },

  sendTripInvite: (data: {
    tripId: string;
    friendUids?: string[];
    friendUserId?: string;
    message?: string;
  }) => {
    if (!data?.tripId || data.tripId === 'undefined') {
      throw new Error('tripId is required');
    }
    const rawUids = Array.isArray(data.friendUids)
      ? data.friendUids
      : data.friendUserId
        ? [data.friendUserId]
        : [];
    const friendUids = rawUids.filter(
      uid => Boolean(uid) && uid !== 'undefined',
    );
    if (friendUids.length === 0) {
      throw new Error('friendUids is required');
    }
    return apiClient.post('/friends/trip-invite', {
      tripId: data.tripId,
      friendUids,
      ...(data.message ? { message: data.message } : {}),
    });
  },

  respondToTripInvite: (data: {
    tripId: string;
    response?: 'interested' | 'going' | 'maybe' | 'declined';
    status?: 'interested' | 'going' | 'maybe' | 'declined';
    inviterUid: string;
  }) => {
    if (!data?.tripId || data.tripId === 'undefined') {
      throw new Error('tripId is required');
    }
    if (!data?.inviterUid || data.inviterUid === 'undefined') {
      throw new Error('inviterUid is required');
    }
    const response = data.response ?? data.status;
    if (!response) {
      throw new Error('response is required');
    }
    return apiClient.post('/friends/trip-invite/respond', {
      tripId: data.tripId,
      response,
      inviterUid: data.inviterUid,
    });
  },

  getMyTripInvites: () => apiClient.get('/friends/trip-invites'),
};
