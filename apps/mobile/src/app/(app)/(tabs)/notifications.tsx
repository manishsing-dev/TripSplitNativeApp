import React, { useMemo, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  RefreshControl,
  Platform,
  Pressable,
  Linking,
  useWindowDimensions,
} from 'react-native';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, isToday, isYesterday } from 'date-fns';

// Hooks & Providers
import {
  useNotifications,
  useMarkAsRead,
  useMarkAllAsRead,
  useDeleteNotification,
  useClearAllNotifications,
} from '../../../hooks';
import {
  useAcceptInvitation,
  useDeclineInvitation,
} from '../../../hooks/useInvitations';
import {
  useAcceptFriendRequest,
  useDeclineFriendRequest,
} from '../../../hooks/useFriends';
import { joinRequestsApi } from '../../../services/api/joinRequests.api';
import { settlementsApi } from '../../../services/api/settlements.api';
import { friendsApi } from '../../../services/api/friends.api';
import { queryKeys } from '../../../hooks/queryKeys';
import { applyCommittedSettlement } from '../../../hooks/useSettlements';
import { useResponsive } from '../../../hooks/useResponsive';
import { assertSessionEpoch, getSessionEpoch } from '../../../db/sessionEpoch';
import {
  closeKnownNotificationClaim,
  isClaimNotification,
  isCurrentPaymentClaim,
  hasCurrentNotificationClaim,
  notificationClaim,
} from '../../../utils/notificationClaims';

const ACTIONABLE_NOTIFICATION_TYPES = [
  'TRIP_INVITATION',
  'TRIP_JOIN_REQUEST',
  'FRIEND_REQUEST',
  'TRIP_FRIEND_INVITE',
  'SETTLEMENT_REQUEST',
];

function isNotificationActionable(item: any): boolean {
  if (!item) return false;
  if (item.isActionable === false) return false;
  const hasButtons =
    Array.isArray(item.actionButtons) && item.actionButtons.length > 0;
  if (item.isActionable === true) {
    return hasButtons || ACTIONABLE_NOTIFICATION_TYPES.includes(item.type);
  }
  if (item.isRead) return false;
  return hasButtons || ACTIONABLE_NOTIFICATION_TYPES.includes(item.type);
}
import { useTheme } from '../../../providers/ThemeProvider';
import { useQueryClient } from '@tanstack/react-query';
import { showToast } from '../../../utils/toast';
import { trustedUpdateLink } from '../../../utils/trustedUpdateLink';
import { showConfirmDialog } from '../../../utils/dialog';

// UI Components
import { GlobalBackground } from '../../../components/ui/GlobalBackground';
import { Card } from '../../../components/ui/Card';
import { Badge } from '../../../components/ui/Badge';
import { EmptyState } from '../../../components/ui/EmptyState';
import { TripTabs } from '../../../components/ui/TripTabs';
import { typeScale } from '@tripsplit/design-system';
import AppIcon from '../../../components/common/AppIcon';
import GlobalLoader from '../../../components/common/GlobalLoader';
import { useAds } from '../../../hooks/useAds';
import { insertAdsIntoList, isAdItem } from '../../../utils/insertAdsIntoList';
import { SponsoredTripCard } from '../../../components/ads/SponsoredTripCard';
import type { Theme } from '../../../theme';

// ============================================================
// CONSTANTS & CATEGORY HELPERS
// ============================================================

type FilterType = 'ALL' | 'UNREAD' | 'ACTIONABLE' | 'FINANCE' | 'TRIPS';

const TYPE_ICONS: Record<string, string> = {
  EXPENSE_ADDED: 'credit-card',
  EXPENSE_UPDATED: 'edit-2',
  EXPENSE_DELETED: 'trash-2',
  EXPENSE_COMMENT_ADDED: 'message-circle',
  EXPENSE_SPLIT_PAID: 'check-circle',
  SETTLEMENT_REQUEST: 'send',
  SETTLEMENT_COMPLETED: 'check-circle',
  SETTLEMENT_DISPUTED: 'alert-circle',
  SETTLEMENT_CALCULATED: 'pie-chart',
  SETTLEMENT_REVERTED: 'rotate-ccw',
  PAYMENT_REVERSED: 'rotate-ccw',
  PAYMENT_REMINDER: 'bell',
  TRIP_FULLY_SETTLED: 'award',
  TRIP_INVITATION: 'mail',
  TRIP_INVITATION_ACCEPTED: 'check',
  TRIP_INVITATION_DECLINED: 'x',
  TRIP_JOIN_REQUEST: 'user-plus',
  TRIP_JOIN_APPROVED: 'thumbs-up',
  TRIP_JOIN_REJECTED: 'thumbs-down',
  TRIP_JOINED: 'user-check',
  TRIP_MEMBER_REMOVED: 'user-minus',
  TRIP_UPDATED: 'edit',
  TRIP_ARCHIVED: 'archive',
  TRIP_COMPLETED: 'flag',
  STOP_ADDED: 'map-pin',
  STOP_UPDATED: 'edit-2',
  STOP_DELETED: 'trash-2',
  EXCHANGE_RATE_UPDATED: 'refresh-cw',
  FRIEND_REQUEST: 'user-plus',
  FRIEND_ACCEPTED: 'user-check',
  FRIEND_REMOVED: 'user-minus',
  FRIEND_BLOCKED: 'slash',
  TRIP_FRIEND_INVITE: 'users',
  TRIP_INVITE_RESPONSE: 'message-square',
  BUDGET_WARNING: 'alert-triangle',
  BUDGET_EXCEEDED: 'alert-octagon',
  BUDGET_ALERT: 'bell',
  ACHIEVEMENT_UNLOCKED: 'star',
  ACHIEVEMENT_PROGRESS: 'trending-up',
  RATE_ALERT_TRIGGERED: 'activity',
  RATE_ALERT: 'trending-down',
  FORGOT_EXPENSE_REMINDER: 'clock',
  WEEKEND_TRIP_REMINDER: 'calendar',
  FRIEND_ACTIVITY: 'activity',
  SETTLEMENT_REMINDER: 'bell',
  MONTHLY_REPORT: 'bar-chart-2',
  SYSTEM_UPDATE: 'zap',
  SYSTEM: 'info',
  WELCOME: 'smile',
  ACCOUNT_VERIFICATION: 'shield',
  PASSWORD_RESET: 'key',
  NEW_DEVICE_LOGIN: 'smartphone',
};

const TYPE_COLORS: Record<string, string> = {
  EXPENSE_ADDED: '#06B6D4',
  EXPENSE_UPDATED: '#8B5CF6',
  EXPENSE_DELETED: '#F43F5E',
  EXPENSE_COMMENT_ADDED: '#10B981',
  EXPENSE_SPLIT_PAID: '#10B981',
  SETTLEMENT_REQUEST: '#F59E0B',
  SETTLEMENT_COMPLETED: '#10B981',
  SETTLEMENT_DISPUTED: '#F43F5E',
  SETTLEMENT_CALCULATED: '#06B6D4',
  SETTLEMENT_REVERTED: '#F43F5E',
  PAYMENT_REVERSED: '#F43F5E',
  PAYMENT_REMINDER: '#F59E0B',
  TRIP_FULLY_SETTLED: '#10B981',
  TRIP_INVITATION: '#6366F1',
  TRIP_INVITATION_ACCEPTED: '#10B981',
  TRIP_INVITATION_DECLINED: '#F43F5E',
  TRIP_JOIN_REQUEST: '#6366F1',
  TRIP_JOIN_APPROVED: '#10B981',
  TRIP_JOIN_REJECTED: '#F43F5E',
  TRIP_JOINED: '#10B981',
  TRIP_MEMBER_REMOVED: '#F43F5E',
  TRIP_UPDATED: '#06B6D4',
  TRIP_ARCHIVED: '#71717A',
  TRIP_COMPLETED: '#10B981',
  STOP_ADDED: '#6366F1',
  STOP_UPDATED: '#06B6D4',
  STOP_DELETED: '#F43F5E',
  EXCHANGE_RATE_UPDATED: '#F59E0B',
  FRIEND_REQUEST: '#EC4899',
  FRIEND_ACCEPTED: '#10B981',
  FRIEND_REMOVED: '#F43F5E',
  FRIEND_BLOCKED: '#18181B',
  TRIP_FRIEND_INVITE: '#6366F1',
  TRIP_INVITE_RESPONSE: '#06B6D4',
  BUDGET_WARNING: '#F59E0B',
  BUDGET_EXCEEDED: '#F43F5E',
  BUDGET_ALERT: '#F59E0B',
  ACHIEVEMENT_UNLOCKED: '#F59E0B',
  ACHIEVEMENT_PROGRESS: '#06B6D4',
  RATE_ALERT_TRIGGERED: '#F59E0B',
  RATE_ALERT: '#06B6D4',
  FORGOT_EXPENSE_REMINDER: '#F59E0B',
  WEEKEND_TRIP_REMINDER: '#6366F1',
  FRIEND_ACTIVITY: '#06B6D4',
  SETTLEMENT_REMINDER: '#F59E0B',
  MONTHLY_REPORT: '#06B6D4',
  SYSTEM_UPDATE: '#71717A',
  SYSTEM: '#71717A',
  WELCOME: '#10B981',
  ACCOUNT_VERIFICATION: '#10B981',
  PASSWORD_RESET: '#F59E0B',
  NEW_DEVICE_LOGIN: '#71717A',
};

const getCategoryName = (type: string): string => {
  if (
    type.startsWith('EXPENSE') ||
    type.startsWith('SETTLEMENT') ||
    type.startsWith('BUDGET') ||
    type.startsWith('PAYMENT')
  ) {
    return 'Finance';
  }
  if (type.startsWith('TRIP') || type.startsWith('STOP')) {
    return 'Trip';
  }
  if (type.startsWith('FRIEND')) {
    return 'Social';
  }
  return 'System';
};

const formatNotificationDate = (dateStr: string) => {
  const d = new Date(dateStr);
  if (isToday(d)) return `Today, ${format(d, 'h:mm a')}`;
  if (isYesterday(d)) return `Yesterday, ${format(d, 'h:mm a')}`;
  return format(d, 'MMM d, h:mm a');
};

const isWeb = Platform.OS === 'web';
const BP_TABLET = 768;
const BP_DESKTOP = 1100;

function useGridColumns() {
  const { width } = useWindowDimensions();
  if (!isWeb) return 1;
  if (width >= BP_DESKTOP) return 2;
  if (width >= BP_TABLET) return 2;
  return 1;
}

// ============================================================
// COMPONENT
// ============================================================

export default function NotificationsScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { isDesktop } = useResponsive();
  const columns = useGridColumns();
  const isGrid = columns > 1;

  const [activeFilter, setActiveFilter] = useState<FilterType>('ALL');
  const [actionInProgressId, setActionInProgressId] = useState<string | null>(
    null,
  );

  const styles = useStyles(theme, isDesktop, columns, isGrid);

  const {
    data,
    isLoading,
    isRefetching,
    isFetching,
    isError,
    isSuccess,
    isPlaceholderData,
    fetchStatus,
    refetch,
  } = useNotifications();
  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );
  const paymentActionsAvailable =
    isSuccess &&
    !isFetching &&
    !isError &&
    !isPlaceholderData &&
    fetchStatus === 'idle';
  const canActOnNotification = useCallback(
    (item: any) =>
      isClaimNotification(item)
        ? paymentActionsAvailable && isCurrentPaymentClaim(item, queryClient)
        : isNotificationActionable(item),
    [paymentActionsAvailable, queryClient],
  );
  const { mutate: markAsRead } = useMarkAsRead();
  const { mutate: markAllAsRead, isPending: isMarkingAllRead } =
    useMarkAllAsRead();
  const { mutate: deleteNotification } = useDeleteNotification();
  const { mutate: clearAllNotifications, isPending: isClearingAll } =
    useClearAllNotifications();
  const { mutate: acceptInvitation } = useAcceptInvitation();
  const { mutate: declineInvitation } = useDeclineInvitation();
  const { mutate: acceptFriendRequest } = useAcceptFriendRequest();
  const { mutate: declineFriendRequest } = useDeclineFriendRequest();

  const notifications = data?.notifications || [];
  const unreadCount = data?.unreadCount || 0;

  const handleClearAll = useCallback(() => {
    const message = 'Delete all notifications from your feed?';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(message)) {
        clearAllNotifications();
      }
    } else {
      showConfirmDialog({
        title: 'Clear All',
        message,
        confirmLabel: 'Clear All',
        destructive: true,
        onConfirm: () => clearAllNotifications(),
      });
    }
  }, [clearAllNotifications]);

  const { isAdFree } = useAds();

  // Filter Logic
  const filteredNotifications = useMemo(() => {
    return notifications.filter((item: any) => {
      const isActionable = canActOnNotification(item);

      if (activeFilter === 'UNREAD') return !item.isRead;
      if (activeFilter === 'ACTIONABLE') return isActionable;
      if (activeFilter === 'FINANCE')
        return getCategoryName(item.type) === 'Finance';
      if (activeFilter === 'TRIPS')
        return getCategoryName(item.type) === 'Trip';
      return true;
    });
  }, [notifications, activeFilter, canActOnNotification]);

  const notificationsWithAds = useMemo(() => {
    return insertAdsIntoList(filteredNotifications, 4, isAdFree);
  }, [filteredNotifications, isAdFree]);

  const actionableCount = useMemo(() => {
    return notifications.filter(canActOnNotification).length;
  }, [notifications, canActOnNotification]);

  const resolveNotificationLocally = useCallback(
    (notificationId: string, shouldMarkRead: boolean) => {
      let wasUnread = false;
      queryClient.setQueriesData(
        { queryKey: ['notifications', 'list'] },
        (old: any) => {
          if (!old) return old;
          const patch = (list: any[]) =>
            list.map(n => {
              if (
                n._id === notificationId ||
                n.notificationId === notificationId
              ) {
                if (!n.isRead) wasUnread = true;
                return {
                  ...n,
                  isRead: true,
                  isActionable: false,
                  actionButtons: [],
                  readAt: n.readAt || new Date().toISOString(),
                };
              }
              return n;
            });
          if (Array.isArray(old)) return patch(old);
          if (Array.isArray(old.notifications)) {
            return { ...old, notifications: patch(old.notifications) };
          }
          return old;
        },
      );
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
      if (shouldMarkRead) markAsRead(notificationId);
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['friends'] });
      queryClient.invalidateQueries({ queryKey: ['settlements'] });
      queryClient.invalidateQueries({ queryKey: ['balances'] });
      queryClient.invalidateQueries({ queryKey: ['trips'] });
    },
    [markAsRead, queryClient],
  );

  const findInvitationByTripId = useCallback(
    async (tripId: string): Promise<string | null> => {
      try {
        const { invitationsApi } =
          await import('../../../services/api/invitations.api');
        const response = await invitationsApi.getPending();

        let pendingInvitations: any[] = [];
        if (response?.data?.invitations) {
          pendingInvitations = response.data.invitations;
        } else if (Array.isArray(response?.data)) {
          pendingInvitations = response.data;
        } else if (Array.isArray(response)) {
          pendingInvitations = response;
        }

        const matchingInvitation = pendingInvitations.find((inv: any) => {
          const invTripId =
            typeof inv.tripId === 'string'
              ? inv.tripId
              : inv.tripId?._id || inv.tripId?.toString();
          return invTripId === tripId && inv.status === 'pending';
        });

        return matchingInvitation?._id || null;
      } catch (error) {
        console.error('Error finding invitation:', error);
        return null;
      }
    },
    [],
  );

  const handleAction = useCallback(
    async (item: any, action: string, buttonValue?: string) => {
      const notificationData = item.data || {};
      const invitationId = notificationData.invitationId;
      const requestId = notificationData.requestId;
      const tripId = notificationData.tripId;
      const inviterUid = notificationData.inviterUid;

      const isAcceptAction =
        action === 'accept' ||
        action === 'accept_invitation' ||
        action === 'accept_friend';
      const isDeclineAction =
        action === 'decline' ||
        action === 'decline_invitation' ||
        action === 'decline_friend';

      setActionInProgressId(item._id);

      const finishAction = () => {
        setActionInProgressId(null);
      };

      const isAlreadyHandledError = (error: any) => {
        const status = error?.response?.status;
        return status === 400 || status === 404 || status === 409;
      };

      if (action === 'confirm_payment' || action === 'reject_payment') {
        const epoch = getSessionEpoch();
        const claim = notificationClaim(item);
        // A stale closure cannot execute if it is no longer the current active claim.
        const state = queryClient.getQueryState(queryKeys.notifications.all());
        const current = queryClient.getQueryData(queryKeys.notifications.all());
        if (
          !claim ||
          state?.fetchStatus !== 'idle' ||
          state.status !== 'success' ||
          !hasCurrentNotificationClaim(current, claim, queryClient, epoch)
        ) {
          finishAction();
          void refetch();
          return;
        }
        try {
          // A socket can be missed while the app is offline. Revalidate the
          // exact claim using a fresh feed before attempting either write.
          const latest = await refetch();
          assertSessionEpoch(epoch);
          if (
            latest.isError ||
            !hasCurrentNotificationClaim(latest.data, claim, queryClient, epoch)
          ) {
            showToast.info(
              'Refresh required',
              'This claim is no longer available or could not be verified.',
            );
            return;
          }
          const response =
            action === 'confirm_payment'
              ? await settlementsApi.confirmTransaction(
                  claim.tripId,
                  claim.transactionId,
                  undefined,
                  claim.claimId,
                )
              : await settlementsApi.rejectPayment(
                  claim.tripId,
                  claim.transactionId,
                  'Payment not received',
                  claim.claimId,
                );
          assertSessionEpoch(epoch);
          if (!response.success)
            throw new Error(response.message || 'Payment action unavailable');
          await closeKnownNotificationClaim(
            queryClient,
            claim,
            action === 'confirm_payment' ? 'confirmed' : 'rejected',
            epoch,
          );
          assertSessionEpoch(epoch);
          await applyCommittedSettlement(
            queryClient,
            claim.tripId,
            response.data,
            epoch,
          );
          assertSessionEpoch(epoch);
          showToast.info(
            action === 'confirm_payment'
              ? 'Payment Confirmed'
              : 'Payment Rejected',
            action === 'confirm_payment'
              ? 'Payment receipt recorded.'
              : 'Payer notified to retry transfer.',
          );
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ['notifications'] }),
            queryClient.invalidateQueries({ queryKey: ['settlements'] }),
            queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
            queryClient.invalidateQueries({ queryKey: ['balances'] }),
            queryClient.invalidateQueries({ queryKey: ['trips'] }),
            queryClient.invalidateQueries({ queryKey: ['expenses'] }),
          ]);
        } catch (error: any) {
          if (epoch !== getSessionEpoch()) return;
          // An error is not proof of a terminal state. Refresh the exact server row.
          const status = error?.statusCode ?? error?.response?.status;
          if ([400, 404, 409].includes(status)) {
            await queryClient.invalidateQueries({
              queryKey: ['notifications'],
            });
            if (epoch === getSessionEpoch())
              showToast.info(
                'Refresh required',
                'Review the current payment claim.',
              );
          } else {
            showToast.fromError(error, 'Failed to process payment action');
          }
        } finally {
          if (epoch === getSessionEpoch()) finishAction();
        }
        return;
      }

      if (action === 'trip_interest' && tripId && inviterUid && buttonValue) {
        try {
          await friendsApi.respondToTripInvite({
            tripId,
            response: buttonValue as
              'interested' | 'going' | 'maybe' | 'declined',
            inviterUid,
          });
          showToast.success(
            'Response Sent',
            'Your trip invite response was recorded.',
          );
          resolveNotificationLocally(item._id, !item.isRead);
        } catch (error: any) {
          if (isAlreadyHandledError(error)) {
            resolveNotificationLocally(item._id, !item.isRead);
          }
          showToast.fromError(error, 'Failed to respond to trip invite');
        } finally {
          finishAction();
        }
        return;
      }

      if (item.type === 'FRIEND_REQUEST') {
        if (!requestId) {
          resolveNotificationLocally(item._id, !item.isRead);
          showToast.warning('Notice', 'Request ID is missing.');
          finishAction();
          return;
        }
        if (isAcceptAction) {
          acceptFriendRequest(requestId, {
            onSuccess: () => {
              resolveNotificationLocally(item._id, !item.isRead);
              finishAction();
            },
            onError: (error: any) => {
              if (isAlreadyHandledError(error)) {
                resolveNotificationLocally(item._id, !item.isRead);
              }
              showToast.fromError(error, 'Failed to accept friend request');
              finishAction();
            },
          });
        } else if (isDeclineAction) {
          declineFriendRequest(requestId, {
            onSuccess: () => {
              resolveNotificationLocally(item._id, !item.isRead);
              finishAction();
            },
            onError: (error: any) => {
              if (isAlreadyHandledError(error)) {
                resolveNotificationLocally(item._id, !item.isRead);
              }
              showToast.fromError(error, 'Failed to decline friend request');
              finishAction();
            },
          });
        } else {
          finishAction();
        }
        return;
      }

      if (
        item.type === 'TRIP_JOIN_REQUEST' ||
        notificationData.type === 'join_request'
      ) {
        if (!tripId || !requestId) {
          finishAction();
          router.push('/(app)/requests');
          return;
        }

        if (isAcceptAction) {
          try {
            const res = await joinRequestsApi.approve(tripId, requestId);
            if (res.success) {
              showToast.success(
                'Approved',
                'Join request approved successfully!',
              );
              resolveNotificationLocally(item._id, !item.isRead);
              queryClient.invalidateQueries({
                queryKey: ['admin-join-requests'],
              });
              queryClient.invalidateQueries({
                queryKey: ['pending-join-requests', tripId],
              });
            } else {
              showToast.error(
                'Failed',
                res.message || 'Failed to approve join request',
              );
            }
          } catch (error: any) {
            if (isAlreadyHandledError(error)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(error, 'Failed to approve join request');
          } finally {
            finishAction();
          }
        } else if (isDeclineAction) {
          try {
            const res = await joinRequestsApi.reject(tripId, requestId);
            if (res.success) {
              showToast.info('Declined', 'Join request declined.');
              resolveNotificationLocally(item._id, !item.isRead);
              queryClient.invalidateQueries({
                queryKey: ['admin-join-requests'],
              });
              queryClient.invalidateQueries({
                queryKey: ['pending-join-requests', tripId],
              });
            } else {
              showToast.error(
                'Failed',
                res.message || 'Failed to decline join request',
              );
            }
          } catch (error: any) {
            if (isAlreadyHandledError(error)) {
              resolveNotificationLocally(item._id, !item.isRead);
            }
            showToast.fromError(error, 'Failed to decline join request');
          } finally {
            finishAction();
          }
        } else {
          finishAction();
        }
        return;
      }

      if (
        action === 'view_details' ||
        action === 'view_trip' ||
        action === 'open_trip'
      ) {
        if (tripId) {
          if (!item.isRead) markAsRead(item._id);
          finishAction();
          router.push(`/(app)/trips/${tripId}` as any);
          return;
        }
        finishAction();
        router.push('/(app)/requests');
        return;
      }

      if (
        action === 'view_settlement' ||
        action === 'settle' ||
        action === 'mark_paid'
      ) {
        if (tripId) {
          if (!item.isRead) markAsRead(item._id);
          finishAction();
          router.push(`/(app)/settlements/${tripId}` as any);
          return;
        }
      }

      if (isAcceptAction) {
        const doAccept = (id: string) => {
          acceptInvitation(id, {
            onSuccess: () => {
              resolveNotificationLocally(item._id, !item.isRead);
              finishAction();
            },
            onError: (err: any) => {
              if (isAlreadyHandledError(err)) {
                resolveNotificationLocally(item._id, !item.isRead);
              }
              showToast.fromError(err, 'Failed to accept invitation');
              finishAction();
            },
          });
        };

        if (invitationId) {
          doAccept(invitationId);
          return;
        }

        if (tripId) {
          const foundId = await findInvitationByTripId(tripId);
          if (foundId) {
            doAccept(foundId);
          } else {
            resolveNotificationLocally(item._id, !item.isRead);
            showToast.warning(
              'Not Found',
              'This invitation may have already been accepted, declined, or expired.',
            );
            finishAction();
          }
          return;
        }

        finishAction();
        router.push('/(app)/requests');
      } else if (isDeclineAction) {
        const doDecline = (id: string) => {
          declineInvitation(id, {
            onSuccess: () => {
              resolveNotificationLocally(item._id, !item.isRead);
              finishAction();
            },
            onError: (err: any) => {
              if (isAlreadyHandledError(err)) {
                resolveNotificationLocally(item._id, !item.isRead);
              }
              showToast.fromError(err, 'Failed to decline invitation');
              finishAction();
            },
          });
        };

        const confirmDecline = (id: string) => {
          if (Platform.OS === 'web') {
            if (
              typeof window !== 'undefined' &&
              window.confirm('Are you sure you want to decline?')
            ) {
              doDecline(id);
            } else {
              finishAction();
            }
          } else {
            showConfirmDialog({
              title: 'Decline Invitation',
              message: 'Are you sure you want to decline?',
              confirmLabel: 'Decline',
              destructive: true,
              onConfirm: () => doDecline(id),
              onCancel: finishAction,
            });
          }
        };

        if (invitationId) {
          confirmDecline(invitationId);
          return;
        }

        if (tripId) {
          const foundId = await findInvitationByTripId(tripId);
          if (foundId) {
            confirmDecline(foundId);
          } else {
            resolveNotificationLocally(item._id, !item.isRead);
            showToast.warning(
              'Not Found',
              'This invitation may have already been responded to or expired.',
            );
            finishAction();
          }
          return;
        }

        finishAction();
        router.push('/(app)/requests');
      } else {
        finishAction();
      }
    },
    [
      acceptInvitation,
      declineInvitation,
      acceptFriendRequest,
      declineFriendRequest,
      markAsRead,
      resolveNotificationLocally,
      queryClient,
      findInvitationByTripId,
      refetch,
    ],
  );

  const renderItem = useCallback(
    ({ item }: { item: any }) => {
      if (isAdItem(item)) {
        return (
          <View style={[styles.notifCardWrapper, { marginVertical: 6 }]}>
            <SponsoredTripCard
              title="Exclusive Hotel & Flight Deals"
              subtitle="Save on hotels & flights across the globe with our verified partners"
              ctaText="Explore Deals →"
            />
          </View>
        );
      }

      const iconName = TYPE_ICONS[item.type] || 'bell';
      const iconColor = TYPE_COLORS[item.type] || theme.colors.primary;
      const category = getCategoryName(item.type);

      const hasActionButtons =
        Array.isArray(item.actionButtons) && item.actionButtons.length > 0;
      const showActions = canActOnNotification(item);
      const isItemProcessing = actionInProgressId === item._id;

      return (
        <View style={styles.notifCardWrapper}>
          <Pressable
            style={({ pressed }) => [
              styles.notifCard,
              !item.isRead && styles.notifUnreadCard,
              isWeb && styles.webHoverable,
              pressed && styles.pressedState,
            ]}
            onPress={() => {
              if (!item.isRead) markAsRead(item._id);

              // App updates are high-trust actions; refuse legacy arbitrary URLs.
              if (
                ['SYSTEM_UPDATE', 'APP_UPDATE'].includes(
                  String(item.type || '').toUpperCase(),
                )
              ) {
                const link = trustedUpdateLink(item.actionUrl);
                if (link) void Linking.openURL(link).catch(() => {});
                else if (item.actionUrl && item.actionUrl !== '/notifications')
                  showToast.warning(
                    'Unverified Update Link',
                    'Open the official Wakeru download page instead.',
                  );
                return;
              }

              // 1. If explicit internal actionUrl or deepLink is provided
              if (item.actionUrl) {
                if (item.actionUrl.startsWith('http')) {
                  Linking.openURL(item.actionUrl).catch(err =>
                    console.error("Couldn't open URL", err),
                  );
                  return;
                }
                // Normalize settlement links
                if (item.actionUrl.includes('/settle') && item.data?.tripId) {
                  router.push(`/(app)/settlements/${item.data.tripId}` as any);
                  return;
                }
                if (item.actionUrl.startsWith('/settlements/')) {
                  router.push(`/(app)${item.actionUrl}` as any);
                  return;
                }
                if (item.actionUrl.startsWith('/trips/')) {
                  router.push(`/(app)${item.actionUrl}` as any);
                  return;
                }
                router.push(item.actionUrl as any);
                return;
              }

              // 2. Settlement / Payment event types route to settlement workspace
              if (
                item.type?.startsWith('SETTLEMENT_') ||
                item.type?.startsWith('PAYMENT_') ||
                item.type === 'TRIP_FULLY_SETTLED'
              ) {
                if (item.data?.tripId) {
                  router.push(`/(app)/settlements/${item.data.tripId}` as any);
                  return;
                }
              }

              // 3. Friend event types route to friends
              if (item.type?.startsWith('FRIEND_')) {
                router.push('/(app)/friends' as any);
                return;
              }

              // 4. Default trip navigation
              if (item.data?.tripId) {
                router.push(`/(app)/trips/${item.data.tripId}` as any);
              }
            }}
            onLongPress={() => {
              const deleteMsg = 'Delete this notification?';
              if (Platform.OS === 'web') {
                if (
                  typeof window !== 'undefined' &&
                  window.confirm(deleteMsg)
                ) {
                  deleteNotification(item._id);
                }
              } else {
                showConfirmDialog({
                  title: 'Delete Notification',
                  message: deleteMsg,
                  confirmLabel: 'Delete',
                  destructive: true,
                  onConfirm: () => deleteNotification(item._id),
                });
              }
            }}
          >
            {/* Unread Glowing Side Pillar */}
            {!item.isRead && (
              <View
                style={[styles.unreadPillar, { backgroundColor: iconColor }]}
              />
            )}

            <View style={styles.cardMain}>
              {/* Top Header Row of Card */}
              <View style={styles.cardHeaderRow}>
                <View style={styles.cardCategoryGroup}>
                  <View
                    style={[
                      styles.iconAura,
                      { backgroundColor: `${iconColor}18` },
                    ]}
                  >
                    <AppIcon name={iconName} size={18} color={iconColor} />
                  </View>
                  <View style={styles.categoryBadgeWrap}>
                    <Text
                      style={[styles.categoryBadgeText, { color: iconColor }]}
                    >
                      {category.toUpperCase()}
                    </Text>
                  </View>
                </View>

                <View style={styles.headerRightControls}>
                  {!item.isRead && (
                    <View style={styles.newIndicatorDot}>
                      <View
                        style={[styles.dotCore, { backgroundColor: iconColor }]}
                      />
                    </View>
                  )}
                  <Text
                    style={[
                      styles.timeText,
                      { color: theme.colors.textTertiary },
                    ]}
                  >
                    {formatNotificationDate(item.createdAt)}
                  </Text>
                  <Pressable
                    onPress={e => {
                      e.stopPropagation();
                      deleteNotification(item._id);
                    }}
                    hitSlop={10}
                    style={styles.deleteIconButton}
                  >
                    <AppIcon
                      name="x"
                      size={13}
                      color={theme.colors.textTertiary}
                    />
                  </Pressable>
                </View>
              </View>

              {/* Text Body */}
              <View style={styles.cardBody}>
                <Text
                  style={[
                    styles.notifTitle,
                    { color: theme.colors.textPrimary },
                  ]}
                  numberOfLines={1}
                >
                  {item.title}
                </Text>
                <Text
                  style={[
                    styles.notifMessage,
                    { color: theme.colors.textSecondary },
                  ]}
                  numberOfLines={3}
                >
                  {item.message}
                </Text>
              </View>

              {/* Interactive Buttons */}
              {showActions && (
                <View style={styles.actionsCluster}>
                  {hasActionButtons ? (
                    item.actionButtons.map((button: any) => (
                      <Pressable
                        key={button.value}
                        disabled={isItemProcessing}
                        style={({ pressed }) => [
                          styles.actionBtnBase,
                          button.style === 'primary'
                            ? styles.actionBtnPrimary
                            : styles.actionBtnDanger,
                          isItemProcessing && { opacity: 0.6 },
                          pressed && styles.pressedState,
                        ]}
                        onPress={e => {
                          e.stopPropagation();
                          handleAction(item, button.action, button.value);
                        }}
                      >
                        {isItemProcessing ? (
                          <GlobalLoader
                            variant="inline"
                            size="small"
                            color={
                              button.style === 'danger'
                                ? theme.colors.danger
                                : theme.colors.accentOn
                            }
                          />
                        ) : (
                          <Text
                            style={[
                              styles.actionBtnLabel,
                              button.style === 'danger'
                                ? styles.actionLabelDanger
                                : styles.actionLabelPrimary,
                            ]}
                          >
                            {button.label}
                          </Text>
                        )}
                      </Pressable>
                    ))
                  ) : item.type === 'FRIEND_REQUEST' ? (
                    <>
                      <Pressable
                        disabled={isItemProcessing}
                        style={({ pressed }) => [
                          styles.actionBtnBase,
                          styles.actionBtnPrimary,
                          isItemProcessing && { opacity: 0.6 },
                          pressed && styles.pressedState,
                        ]}
                        onPress={e => {
                          e.stopPropagation();
                          handleAction(item, 'accept');
                        }}
                      >
                        {isItemProcessing ? (
                          <GlobalLoader
                            variant="inline"
                            size="small"
                            color={theme.colors.accentOn}
                          />
                        ) : (
                          <>
                            <AppIcon
                              name="check"
                              size={14}
                              color={theme.colors.accentOn}
                            />
                            <Text
                              style={[
                                styles.actionBtnLabel,
                                styles.actionLabelPrimary,
                              ]}
                            >
                              Accept
                            </Text>
                          </>
                        )}
                      </Pressable>
                      <Pressable
                        disabled={isItemProcessing}
                        style={({ pressed }) => [
                          styles.actionBtnBase,
                          styles.actionBtnDanger,
                          isItemProcessing && { opacity: 0.6 },
                          pressed && styles.pressedState,
                        ]}
                        onPress={e => {
                          e.stopPropagation();
                          handleAction(item, 'decline');
                        }}
                      >
                        {isItemProcessing ? (
                          <GlobalLoader
                            variant="inline"
                            size="small"
                            color={theme.colors.danger}
                          />
                        ) : (
                          <>
                            <AppIcon
                              name="x"
                              size={14}
                              color={theme.colors.danger}
                            />
                            <Text
                              style={[
                                styles.actionBtnLabel,
                                styles.actionLabelDanger,
                              ]}
                            >
                              Decline
                            </Text>
                          </>
                        )}
                      </Pressable>
                    </>
                  ) : (
                    <Pressable
                      style={({ pressed }) => [
                        styles.actionBtnBase,
                        styles.actionBtnPrimary,
                        pressed && styles.pressedState,
                      ]}
                      onPress={e => {
                        e.stopPropagation();
                        if (!item.isRead) markAsRead(item._id);
                        if (
                          item.data?.tripId &&
                          item.type !== 'TRIP_JOIN_REQUEST'
                        ) {
                          router.push(
                            `/(app)/trips/${item.data.tripId}` as any,
                          );
                        } else {
                          router.push('/(app)/requests');
                        }
                      }}
                    >
                      <Text
                        style={[
                          styles.actionBtnLabel,
                          styles.actionLabelPrimary,
                        ]}
                      >
                        View Details
                      </Text>
                      <AppIcon
                        name="arrow-right"
                        size={14}
                        color={theme.colors.accentOn}
                      />
                    </Pressable>
                  )}
                </View>
              )}
            </View>
          </Pressable>
        </View>
      );
    },
    [
      theme,
      styles,
      markAsRead,
      deleteNotification,
      handleAction,
      actionInProgressId,
      canActOnNotification,
    ],
  );

  const filterOptions: { label: string; key: FilterType; count?: number }[] = [
    { label: 'All', key: 'ALL', count: notifications.length },
    { label: 'Unread', key: 'UNREAD', count: unreadCount },
    { label: 'Actionable', key: 'ACTIONABLE', count: actionableCount },
    { label: 'Finances', key: 'FINANCE' },
    { label: 'Trips', key: 'TRIPS' },
  ];

  return (
    <View style={styles.container}>
      <Stack.Screen options={{ headerShown: false }} />
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        <GlobalBackground />
      </View>

      {/* Top Navigation Bar */}
      <View
        style={[
          styles.headerContainer,
          { paddingTop: Platform.OS === 'web' ? 20 : insets.top + 12 },
        ]}
      >
        <View style={styles.headerInner}>
          <View style={styles.headerLeftGroup}>
            <Pressable
              onPress={() => router.back()}
              style={({ pressed }) => [
                styles.backBtnWrap,
                { backgroundColor: theme.colors.surface },
                pressed && { opacity: 0.7 },
              ]}
              hitSlop={10}
            >
              <AppIcon
                name="arrow-left"
                size={18}
                color={theme.colors.textPrimary}
              />
            </Pressable>
            <View>
              <Text
                style={[
                  styles.headerTitle,
                  { color: theme.colors.textPrimary },
                ]}
              >
                Notifications
              </Text>
              <Text
                style={[styles.headerSub, { color: theme.colors.textTertiary }]}
              >
                {isError
                  ? 'Notifications unavailable. Pull to retry.'
                  : isFetching
                    ? 'Checking notifications…'
                    : unreadCount > 0
                      ? `You have ${unreadCount} unread alerts`
                      : 'All caught up'}
              </Text>
            </View>
          </View>

          {/* Batch Action Buttons */}
          <View style={styles.headerActions}>
            {unreadCount > 0 && (
              <Pressable
                disabled={isMarkingAllRead || isClearingAll}
                onPress={() => markAllAsRead()}
                style={({ pressed }) => [
                  styles.batchBtn,
                  { backgroundColor: theme.colors.surface },
                  (isMarkingAllRead || isClearingAll) && { opacity: 0.6 },
                  pressed && styles.pressedState,
                ]}
              >
                {isMarkingAllRead ? (
                  <GlobalLoader
                    variant="inline"
                    size="small"
                    color={theme.colors.primary}
                  />
                ) : (
                  <>
                    <AppIcon
                      name="check-check"
                      size={14}
                      color={theme.colors.accent}
                    />
                    <Text
                      style={[
                        styles.batchBtnText,
                        { color: theme.colors.accent },
                      ]}
                    >
                      Mark all read
                    </Text>
                  </>
                )}
              </Pressable>
            )}
            {notifications.length > 0 && (
              <Pressable
                disabled={isClearingAll || isMarkingAllRead}
                onPress={handleClearAll}
                style={({ pressed }) => [
                  styles.batchBtn,
                  { backgroundColor: theme.colors.surface },
                  (isClearingAll || isMarkingAllRead) && { opacity: 0.6 },
                  pressed && styles.pressedState,
                ]}
              >
                {isClearingAll ? (
                  <GlobalLoader
                    variant="inline"
                    size="small"
                    color={theme.colors.textSecondary}
                  />
                ) : (
                  <>
                    <AppIcon
                      name="trash-2"
                      size={14}
                      color={theme.colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.batchBtnText,
                        { color: theme.colors.textSecondary },
                      ]}
                    >
                      Clear
                    </Text>
                  </>
                )}
              </Pressable>
            )}
          </View>
        </View>

        {/* Filter Pill Row */}
        <View style={styles.filterRowWrapper}>
          <TripTabs<FilterType>
            tabs={filterOptions.map(f => ({
              id: f.key,
              label: f.label,
              badge: f.count && f.count > 0 ? f.count : undefined,
            }))}
            activeTab={activeFilter}
            onChange={setActiveFilter}
            variant="segmented"
            size="sm"
            scrollable
          />
        </View>
      </View>

      {/* List Feed */}
      <View style={styles.webWrapper}>
        <FlatList
          key={`cols-${columns}`}
          data={notificationsWithAds}
          keyExtractor={(item: any) => (isAdItem(item) ? item.adId : item._id)}
          renderItem={renderItem}
          numColumns={columns}
          columnWrapperStyle={isGrid ? styles.row : undefined}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 80 },
          ]}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={refetch}
              colors={[theme.colors.primary]}
              tintColor={theme.colors.primary}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              {isLoading && !notifications.length ? (
                <View style={{ paddingVertical: 40, alignItems: 'center' }}>
                  <GlobalLoader
                    variant="inline"
                    size="medium"
                    message="Loading notifications..."
                  />
                </View>
              ) : (
                <EmptyState
                  icon="🎉"
                  title={
                    activeFilter === 'ALL'
                      ? 'Zero inbox achieved'
                      : 'No notifications in this filter'
                  }
                  description={
                    activeFilter === 'ALL'
                      ? 'You are up to date on all group activities, payments, and trip schedules.'
                      : 'Switch filters to see other notifications or check back later.'
                  }
                />
              )}
            </View>
          }
        />
      </View>
    </View>
  );
}

// ============================================================
// STYLES
// ============================================================

const useStyles = (
  theme: Theme,
  isDesktop: boolean,
  columns: number,
  isGrid: boolean,
) => {
  return useMemo(
    () =>
      StyleSheet.create({
        container: { flex: 1, backgroundColor: 'transparent' },
        webWrapper: { flex: 1, width: '100%' },
        pressedState: { opacity: 0.85, transform: [{ scale: 0.985 }] },
        webHoverable: {
          ...(isWeb
            ? {
                cursor: 'pointer',
                transition: 'all 0.2s cubic-bezier(0.16, 1, 0.3, 1)',
              }
            : {}),
        } as any,

        // Top Navigation
        headerContainer: {
          paddingBottom: 10,
          borderBottomWidth: 1,
          borderBottomColor: theme.colors.border,
          zIndex: 10,
        },
        headerInner: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          width: '100%',
          maxWidth: 1300,
          alignSelf: 'center',
          paddingHorizontal: isDesktop ? 24 : 16,
          marginBottom: 10,
        },
        headerLeftGroup: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
        },
        backBtnWrap: {
          width: 38,
          height: 38,
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: 12,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        headerTitle: {
          ...typeScale.title,
          fontSize: 20,
          fontWeight: '700',
        },
        headerSub: {
          ...typeScale.caption,
          marginTop: 1,
        },
        headerActions: {
          flexDirection: 'row',
          gap: 8,
          alignItems: 'center',
        },
        batchBtn: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 12,
          paddingVertical: 7,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: theme.colors.border,
        },
        batchBtnText: {
          fontSize: 12,
          fontWeight: '700',
          letterSpacing: 0.2,
        },

        // Filter Pills
        filterRowWrapper: {
          width: '100%',
          maxWidth: 1300,
          alignSelf: 'center',
          paddingHorizontal: isDesktop ? 24 : 16,
        },

        // List
        listContent: {
          width: '100%',
          maxWidth: 1300,
          alignSelf: 'center',
          padding: isDesktop ? 24 : 16,
          gap: 12,
        },
        row: {
          gap: 12,
        },
        emptyContainer: {
          paddingVertical: 60,
          alignItems: 'center',
          justifyContent: 'center',
        },

        // Notification Cards
        notifCardWrapper: {
          flex: isGrid ? 1 : undefined,
          maxWidth: isGrid ? `${100 / columns}%` : '100%',
        },
        notifCard: {
          borderRadius: 20,
          padding: 16,
          backgroundColor: theme.colors.surface,
          borderWidth: 1,
          borderColor: theme.colors.border,
          position: 'relative',
          overflow: 'hidden',
        },
        notifUnreadCard: {
          borderColor: theme.colors.accent,
        },
        unreadPillar: {
          position: 'absolute',
          left: 0,
          top: 0,
          bottom: 0,
          width: 4,
        },
        cardMain: {
          flex: 1,
        },

        // Card Top Row
        cardHeaderRow: {
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: 10,
        },
        cardCategoryGroup: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        iconAura: {
          width: 32,
          height: 32,
          borderRadius: 10,
          alignItems: 'center',
          justifyContent: 'center',
        },
        categoryBadgeWrap: {
          paddingHorizontal: 8,
          paddingVertical: 2,
          borderRadius: 6,
          backgroundColor: theme.isDark
            ? 'rgba(255,255,255,0.05)'
            : 'rgba(0,0,0,0.03)',
        },
        categoryBadgeText: {
          fontSize: 10,
          fontWeight: '800',
          letterSpacing: 0.6,
        },
        headerRightControls: {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        },
        newIndicatorDot: {
          width: 8,
          height: 8,
          borderRadius: 4,
          alignItems: 'center',
          justifyContent: 'center',
        },
        dotCore: {
          width: 6,
          height: 6,
          borderRadius: 3,
        },
        timeText: {
          fontSize: 11,
          fontWeight: '600',
        },
        deleteIconButton: {
          width: 24,
          height: 24,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: theme.isDark
            ? 'rgba(255,255,255,0.04)'
            : 'rgba(0,0,0,0.03)',
          marginLeft: 2,
        },

        // Content
        cardBody: {
          gap: 3,
        },
        notifTitle: {
          fontSize: 14,
          fontWeight: '800',
          letterSpacing: -0.2,
        },
        notifMessage: {
          fontSize: 13,
          lineHeight: 19,
          fontWeight: '500',
        },

        // Actions Cluster
        actionsCluster: {
          flexDirection: 'row',
          gap: 8,
          marginTop: 14,
          paddingTop: 12,
          borderTopWidth: 1,
          borderTopColor: theme.isDark
            ? 'rgba(255,255,255,0.06)'
            : 'rgba(0,0,0,0.04)',
        },
        actionBtnBase: {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          paddingHorizontal: 14,
          paddingVertical: 8,
          borderRadius: 12,
          borderWidth: 1,
        },
        actionBtnPrimary: {
          backgroundColor: theme.colors.accent,
          borderColor: theme.colors.accent,
        },
        actionBtnDanger: {
          backgroundColor: theme.colors.dangerBg,
          borderColor: theme.colors.danger,
        },
        actionBtnLabel: {
          fontSize: 12,
          fontWeight: '700',
        },
        actionLabelPrimary: {
          color: theme.colors.accentOn,
        },
        actionLabelDanger: {
          color: theme.colors.danger,
        },
      }),
    [theme, isDesktop, columns, isGrid],
  );
};
