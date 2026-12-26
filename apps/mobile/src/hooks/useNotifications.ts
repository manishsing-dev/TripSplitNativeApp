import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { notificationsApi } from '../services/api';
import { queryKeys } from './queryKeys';
import { showToast } from '../utils/toast';
import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { reconcileClaimNotifications } from '../utils/notificationClaims';

// ============================================================
// Notifications List
// ============================================================

export function useNotifications(filters?: Record<string, any>) {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: queryKeys.notifications.all(filters),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const response = await notificationsApi.getNotifications(filters);
      assertSessionEpoch(epoch);
      if (!response.success || !Array.isArray(response.data?.notifications)) {
        throw new Error('Notifications unavailable');
      }
      return reconcileClaimNotifications(queryClient, response.data, epoch);
    },
    refetchOnMount: 'always',
  });
}

// ============================================================
// Unread Count
// ============================================================

export function useUnreadCount() {
  return useQuery({
    queryKey: queryKeys.notifications.unreadCount,
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const response = await notificationsApi.getUnreadCount();
      assertSessionEpoch(epoch);
      const count = response.data?.unreadCount;
      if (
        !response.success ||
        typeof count !== 'number' ||
        !Number.isFinite(count) ||
        count < 0
      ) {
        throw new Error('Unread notification count unavailable');
      }
      return count;
    },
    staleTime: 15000,
  });
}

// ============================================================
// Mark as Read (Optimistic)
// ============================================================

export function useMarkAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      return notificationsApi.markAsRead(notificationId);
    },
    onMutate: async (notificationId: string) => {
      // Cancel outgoing queries
      await queryClient.cancelQueries({ queryKey: ['notifications'] });

      // Snapshot previous state
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      let wasUnread = false;

      // Optimistically update notifications list
      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: any) => {
          if (!old) return old;
          const updateList = (list: any[]) =>
            list.map(n => {
              if (
                n._id === notificationId ||
                n.notificationId === notificationId
              ) {
                if (!n.isRead) wasUnread = true;
                return { ...n, isRead: true, readAt: new Date().toISOString() };
              }
              return n;
            });

          if (Array.isArray(old)) return updateList(old);
          if (Array.isArray(old.notifications)) {
            return { ...old, notifications: updateList(old.notifications) };
          }
          return old;
        },
      );

      // Optimistically decrement unread count only when notification was unread
      if (wasUnread) {
        queryClient.setQueryData(
          queryKeys.notifications.unreadCount,
          (prev: any) => {
            const count =
              typeof prev === 'number' ? prev : (prev?.unreadCount ?? 1);
            return Math.max(0, count - 1);
          },
        );
      }

      return { previousData };
    },
    onError: (_err, _id, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// ============================================================
// Mark All as Read (Optimistic)
// ============================================================

export function useMarkAllAsRead() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return notificationsApi.markAllAsRead();
    },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });

      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      // Optimistically mark all as read in cache
      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: any) => {
          if (!old) return old;
          const markAll = (list: any[]) =>
            list.map(n => ({
              ...n,
              isRead: true,
              readAt: new Date().toISOString(),
            }));

          if (Array.isArray(old)) return markAll(old);
          if (Array.isArray(old.notifications)) {
            return {
              ...old,
              notifications: markAll(old.notifications),
              unreadCount: 0,
            };
          }
          return old;
        },
      );

      // Optimistically zero unread count
      queryClient.setQueryData(queryKeys.notifications.unreadCount, 0);

      return { previousData };
    },
    onSuccess: () => {
      showToast.success('Done', 'All notifications marked as read.');
    },
    onError: (err: any, _vars, context) => {
      showToast.fromError(err, 'Failed to mark all as read');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// ============================================================
// Delete Notification (Optimistic)
// ============================================================

export function useDeleteNotification() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (notificationId: string) => {
      return notificationsApi.deleteNotification(notificationId);
    },
    onMutate: async (notificationId: string) => {
      await queryClient.cancelQueries({ queryKey: ['notifications'] });

      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      // Optimistically remove from list
      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: any) => {
          if (!old) return old;
          const filterOut = (list: any[]) =>
            list.filter(
              n =>
                n._id !== notificationId && n.notificationId !== notificationId,
            );

          if (Array.isArray(old)) return filterOut(old);
          if (Array.isArray(old.notifications)) {
            const filtered = filterOut(old.notifications);
            return {
              ...old,
              notifications: filtered,
              pagination: {
                ...(old.pagination || {}),
                total: Math.max(0, (old.pagination?.total || 1) - 1),
              },
            };
          }
          return old;
        },
      );

      return { previousData };
    },
    onSuccess: () => {
      showToast.info('Notification removed');
    },
    onError: (err: any, _id, context) => {
      showToast.fromError(err, 'Failed to delete notification');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// ============================================================
// Clear All Notifications (Instant Optimistic & Reliable Cache Sync)
// ============================================================

export function useClearAllNotifications() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return notificationsApi.clearAll();
    },
    onMutate: async () => {
      // Cancel any outgoing refetches so they don't overwrite our optimistic update
      await queryClient.cancelQueries({ queryKey: ['notifications'] });

      // Snapshot previous value for rollback
      const previousData = queryClient.getQueryData(
        queryKeys.notifications.all(),
      );

      // Optimistically clear all notification queries immediately
      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        () => ({
          notifications: [],
          pagination: {
            total: 0,
            page: 1,
            limit: 20,
            pages: 0,
            hasMore: false,
          },
          unreadCount: 0,
        }),
      );

      // Optimistically set unread count to 0
      queryClient.setQueryData(queryKeys.notifications.unreadCount, 0);

      // Optimistically set stats
      queryClient.setQueryData(queryKeys.notifications.stats, {
        total: 0,
        unread: 0,
        read: 0,
      });

      return { previousData };
    },
    onSuccess: () => {
      showToast.success('Feed Cleared', 'All notifications have been removed.');
    },
    onError: (err: any, _variables, context) => {
      showToast.fromError(err, 'Failed to clear notifications');
      if (context?.previousData) {
        queryClient.setQueryData(
          queryKeys.notifications.all(),
          context.previousData,
        );
      }
    },
    onSettled: () => {
      // Sweep all notification caches and dashboard badges
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// ============================================================
// Notification Stats
// ============================================================

export function useNotificationStats() {
  return useQuery({
    queryKey: queryKeys.notifications.stats,
    queryFn: async () => {
      const response = await notificationsApi.getNotificationStats();
      return response.data?.stats || null;
    },
  });
}

// ============================================================
// Mark As Read By Type
// ============================================================

export function useMarkAsReadByType() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (type: string) => {
      return notificationsApi.markAsReadByType(type);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}

// ============================================================
// Delete Old Notifications
// ============================================================

export function useDeleteOldNotifications() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (days: number = 30) => {
      return notificationsApi.deleteOld(days);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });
}
