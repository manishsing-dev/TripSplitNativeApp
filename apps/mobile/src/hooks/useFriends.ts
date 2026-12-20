import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { friendsApi } from '../services/api/friends.api';
import { showToast } from '../utils/toast';
import { useDebouncedValue } from './useDebouncedValue';

// ============================================================
// Get Friends List
// ============================================================

export function useFriends(search?: string) {
  return useQuery({
    queryKey: ['friends', 'list', search],
    queryFn: async () => {
      const response = await friendsApi.getFriends(search);
      return response.data?.friends || [];
    },
    staleTime: 30000,
  });
}

// ============================================================
// Get Pending Requests
// ============================================================

export interface IFriendRequest {
  _id: string;
  fromUserId: string;
  fromName: string;
  fromPhotoURL: string;
  toUserId: string;
  toName: string;
  toPhotoURL: string;
  status: 'pending' | 'accepted' | 'declined' | string;
  message?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export function usePendingRequests() {
  return useQuery({
    queryKey: ['friends', 'requests'],
    queryFn: async (): Promise<IFriendRequest[]> => {
      const response = await friendsApi.getPendingRequests();
      return response.data?.requests || [];
    },
    staleTime: 15000,
  });
}

// ============================================================
// Get Suggestions
// ============================================================

export function useFriendSuggestions(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: ['friends', 'suggestions'],
    queryFn: async () => {
      const response = await friendsApi.getSuggestions();
      return response.data?.suggestions || [];
    },
    enabled: options?.enabled,
    staleTime: 60000,
  });
}

// ============================================================
// Send Friend Request
// ============================================================

export function useSendFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      toUserId,
      message,
    }: {
      toUserId: string;
      message?: string;
    }) => {
      const response = await friendsApi.sendRequest(toUserId, message);
      return response.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      showToast.success('Request Sent', 'Friend request sent successfully.');
    },
  });
}

// ============================================================
// Accept Request
// ============================================================

export function useAcceptFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return friendsApi.acceptRequest(requestId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.success('Friend Added! 🎉', 'You are now friends.');
    },
  });
}

// ============================================================
// Decline Request
// ============================================================

export function useDeclineFriendRequest() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (requestId: string) => {
      return friendsApi.declineRequest(requestId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Request Declined');
    },
  });
}

// ============================================================
// Remove Friend
// ============================================================

export function useRemoveFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendUserId: string) => {
      return friendsApi.removeFriend(friendUserId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Friend Removed');
    },
  });
}

// ============================================================
// Search Users
// ============================================================

export function useSearchUsers(query: string, delayMs = 300) {
  const debouncedQuery = useDebouncedValue(query.trim(), delayMs);
  return useQuery({
    queryKey: ['friends', 'search', debouncedQuery],
    queryFn: async ({ signal }) => {
      if (debouncedQuery.length < 2) return [];
      const response = await friendsApi.searchUsers(debouncedQuery, signal);
      return response.data?.users || [];
    },
    enabled: debouncedQuery.length >= 2,
    staleTime: 10000,
  });
}

// ============================================================
// Check Friendship
// ============================================================

export function useCheckFriendship(friendUserId: string) {
  return useQuery({
    queryKey: ['friends', 'check', friendUserId],
    queryFn: async () => {
      const response = await friendsApi.checkFriendship(friendUserId);
      return response.data;
    },
    enabled: !!friendUserId,
    staleTime: 30000,
  });
}

// ============================================================
// Block Friend
// ============================================================

export function useBlockFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendUserId: string) => {
      return friendsApi.blockFriend(friendUserId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('User Blocked');
    },
  });
}

// ============================================================
// Mute Friend
// ============================================================

export function useMuteFriend() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (friendUserId: string) => {
      return friendsApi.muteFriend(friendUserId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      showToast.info('Friend Updated');
    },
  });
}

// ============================================================
// Trip Invites
// ============================================================

export function useSendTripInvite() {
  return useMutation({
    mutationFn: async (data: {
      tripId: string;
      friendUids?: string[];
      friendUserId?: string;
      message?: string;
    }) => {
      return friendsApi.sendTripInvite(data);
    },
    onSuccess: () => {
      showToast.success('Invite Sent! ✉️', 'Trip invitation has been sent.');
    },
  });
}

export function useRespondToTripInvite() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (data: {
      tripId: string;
      response?: 'going' | 'interested' | 'maybe' | 'declined';
      status?: 'going' | 'interested' | 'maybe' | 'declined';
      inviterUid: string;
    }) => {
      return friendsApi.respondToTripInvite(data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['friends', 'trip-invites'] });
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
      showToast.success('Response Sent');
    },
  });
}

export function useMyTripInvites() {
  return useQuery({
    queryKey: ['friends', 'trip-invites'],
    queryFn: async () => {
      const response = await friendsApi.getMyTripInvites();
      return response.data?.invites || [];
    },
    staleTime: 15000,
  });
}

// ============================================================
// Get Friend Details (Mocked for Redesign)
// ============================================================

export function useFriendDetails(userId?: string) {
  return useQuery({
    queryKey: ['friends', 'details', userId],
    queryFn: async () => {
      if (!userId) return null;
      const response = await friendsApi.getFriendDetails(userId);
      return response.data?.details || null;
    },
    enabled: !!userId,
    staleTime: 60000,
  });
}
