import { useEffect, useRef, useCallback } from 'react';
import { io, Socket } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { Linking, Vibration } from 'react-native';
import { appAlert, showConfirmDialog } from '../utils/dialog';
import config from '../config';
import { useAuthStore } from '../stores/auth.store';
import { useThemeStore } from '../stores/theme.store';
import { queryKeys } from './queryKeys';
import { storage } from '../utils/storage';
import { appLogger } from '../services/logger/appLogger';
import { getSessionEpoch } from '../db/sessionEpoch';

// ============================================================
// Dev-only safe logger
// ============================================================
const logSocket = (...args: any[]) => {
  appLogger.debug('SOCKET', args.map(a => String(a)).join(' '));
};

// ============================================================
// Types
// ============================================================

interface ExpenseEvent {
  type: string;
  tripId: string;
  expenseId: string;
  title: string;
  amount: number;
  currency: string;
  paidBy: string;
  timestamp: string;
}

interface SettlementEvent {
  type: string;
  tripId: string;
  amount: number;
  currency: string;
  fromName?: string;
  userName?: string;
  timestamp: string;
}

interface InvitationEvent {
  type: string;
  invitationId: string;
  tripId: string;
  tripTitle: string;
  inviterName?: string;
  userName?: string;
  message?: string;
  timestamp: string;
}

interface StopEvent {
  type: string;
  tripId: string;
  stopName: string;
  timestamp: string;
}

// ============================================================
// Socket Hook
// ============================================================

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const tokens = useAuthStore(s => s.tokens);
  const queryClient = useQueryClient();

  // ============================================================
  // Connect / Disconnect
  // ============================================================

  useEffect(() => {
    if (!tokens?.accessToken) {
      // Disconnect if logged out
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    // Keep existing connected socket auth token updated
    if (socketRef.current) {
      socketRef.current.auth = { token: tokens.accessToken };
      if (socketRef.current.connected) return;
    }

    const socketUrl = config.API_URL.replace('/api/v1', '');

    const socket = io(socketUrl, {
      auth: { token: tokens.accessToken },
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });

    socket.on('connect', () => {
      appLogger.info('SOCKET', `Connected (${socket.id}) -> ${socketUrl}`);
    });

    socket.on('disconnect', reason => {
      appLogger.warn('SOCKET', `Disconnected (${reason})`);
    });

    socket.on('connect_error', async error => {
      appLogger.warn('SOCKET', `Connect error: ${error.message}`, {
        socketUrl,
      });
      if (
        error.message.includes('Invalid authentication token') ||
        error.message.includes('Authentication token required') ||
        error.message.includes('jwt expired')
      ) {
        try {
          const storedTokens = await storage.getTokens();
          if (storedTokens?.refreshToken) {
            const { authApi } = require('../services/api');
            const refreshRes = await authApi.refreshToken(
              storedTokens.refreshToken,
            );
            if (refreshRes.success && refreshRes.data) {
              await storage.saveTokens(refreshRes.data);
              useAuthStore.setState({ tokens: refreshRes.data });
              if (socketRef.current) {
                socketRef.current.auth = { token: refreshRes.data.accessToken };
                socketRef.current.connect();
              }
            }
          }
        } catch (refreshErr) {
          console.warn('Socket token auto-recovery failed:', refreshErr);
        }
      }
    });

    socket.on('reconnect', attemptNumber => {
      logSocket('🔌 Socket reconnected after', attemptNumber, 'attempts');
    });

    socketRef.current = socket;

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [tokens?.accessToken]);

  // ============================================================
  // Event Listeners — Invalidate React Query Cache
  // ============================================================

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket) return;

    // ── Expense Events ──────────────────────────────────────
    socket.on('expense:added', (data: ExpenseEvent) => {
      logSocket('📩 expense:added', data.title);
      // Invalidate all expense-related queries
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      if (data.tripId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.refetchQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.settlements.detail(data.tripId),
        });
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['trips'] });
    });

    socket.on('expense:updated', (data: ExpenseEvent) => {
      logSocket('📩 expense:updated', data.title);
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(data.expenseId),
      });
      if (data.tripId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.refetchQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(data.tripId),
        });
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['trips'] });
    });

    socket.on('expense:deleted', (data: ExpenseEvent) => {
      logSocket('📩 expense:deleted', data.title);
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      if (data.tripId) {
        queryClient.invalidateQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.refetchQueries({
          queryKey: ['expenses', 'trip', data.tripId],
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.settlements.detail(data.tripId),
        });
        queryClient.refetchQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['trips'] });
    });

    socket.on('expense:comment_added', (data: any) => {
      logSocket('📩 expense:comment_added', data.title, data.authorName);
      // Instantly refresh the specific expense's details to show the new comment
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(data.expenseId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all }); // Update lists if they show comment counts

      // We do not show an intrusive alert here because the user will get a notification,
      // and if they are on the screen, they will see it pop up. We can just invalidate cache.
    });

    socket.on('expense:comment_deleted', (data: any) => {
      logSocket('📩 expense:comment_deleted', data.title);
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(data.expenseId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    });

    // ── Settlement Events ───────────────────────────────────
    socket.on('settlement:request', (data: SettlementEvent) => {
      logSocket('📩 settlement:request', data.amount, data.currency);
      queryClient.invalidateQueries({
        queryKey: queryKeys.settlements.detail(data.tripId),
      });
      appAlert(
        'Settlement Request',
        `${data.fromName || 'Someone'} requests ${data.amount} ${data.currency}`,
      );
    });

    socket.on('settlement:completed', (data: SettlementEvent) => {
      logSocket('📩 settlement:completed', data.amount, data.currency);
      queryClient.invalidateQueries({
        queryKey: queryKeys.settlements.detail(data.tripId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(data.tripId),
      });

      const role = (data as any).role;
      if (role === 'recipient') {
        appAlert(
          'Payment Received!',
          `You received ${data.amount} ${data.currency}`,
        );
      }
    });

    // Revert/reject update events identify the transaction, not the claim version.
    // Cancel pre-event reads and fetch authoritative notification and settlement state.
    const listenerEpoch = getSessionEpoch();
    socket.on(
      'settlement:updated',
      async (data: { tripId?: string; action?: string }) => {
        if (listenerEpoch !== getSessionEpoch()) return;
        await Promise.all([
          queryClient.cancelQueries({ queryKey: ['notifications'] }),
          queryClient.cancelQueries({ queryKey: ['settlements'] }),
        ]);
        if (listenerEpoch !== getSessionEpoch()) return;
        void queryClient.invalidateQueries({ queryKey: ['notifications'] });
        void queryClient.invalidateQueries({ queryKey: ['settlements'] });
        void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        void queryClient.invalidateQueries({ queryKey: ['balances'] });
        if (data?.tripId) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.trips.summary(data.tripId),
          });
          void queryClient.invalidateQueries({
            queryKey: queryKeys.trips.detail(data.tripId),
          });
        }
      },
    );

    // ── Invitation Events ───────────────────────────────────
    socket.on('invitation:received', (data: InvitationEvent) => {
      logSocket('📩 invitation:received', data.tripTitle);
      queryClient.invalidateQueries({ queryKey: ['invitations', 'pending'] });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });

      appAlert(
        'Trip Invitation! 🎉',
        data.message ||
          `${data.inviterName || 'Someone'} invited you to "${data.tripTitle}"`,
        [
          { text: 'Later', style: 'cancel' },
          {
            text: 'View',
            onPress: () => {
              // Navigate to trip or invitations screen
            },
          },
        ],
      );
    });

    socket.on('invitation:accepted', (data: InvitationEvent) => {
      logSocket('📩 invitation:accepted', data.userName);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });

      appAlert(
        'Invitation Accepted ✅',
        `${data.userName || 'Someone'} accepted your invitation to "${data.tripTitle}"`,
      );
    });

    socket.on('invitation:declined', (data: InvitationEvent) => {
      logSocket('📩 invitation:declined', data.userName);
      queryClient.invalidateQueries({ queryKey: ['invitations'] });

      appAlert(
        'Invitation Declined ❌',
        `${data.userName || 'Someone'} declined your invitation to "${data.tripTitle}"`,
      );
    });

    // ── Trip Events ─────────────────────────────────────────
    socket.on('trip:updated', (data: any) => {
      logSocket('📩 trip:updated', data?.tripId);
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.latest });
      if (data?.tripId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.detail(data.tripId),
        });
        queryClient.invalidateQueries({
          queryKey: queryKeys.trips.summary(data.tripId),
        });
      }
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
    });

    socket.on('trip:member_joined', (data: any) => {
      logSocket('📩 trip:member_joined', data.joinerName);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    // ── Stop Events ─────────────────────────────────────────
    socket.on('stop:added', (data: StopEvent) => {
      logSocket('📩 stop:added', data.stopName);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(data.tripId),
      });
    });

    socket.on('stop:rate_updated', (data: any) => {
      logSocket('📩 stop:rate_updated', data.stopName, data.newRate);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    // ── Global App Events ───────────────────────────────────
    socket.on('user:preferences_updated', (data: any) => {
      logSocket('📩 user:preferences_updated');
      if (data.preferences?.appearance || data.preferences?.theme) {
        useThemeStore
          .getState()
          .hydrateFromBackend(
            data.preferences.appearance,
            data.preferences.theme,
          );
      }
      queryClient.invalidateQueries({
        queryKey: queryKeys.auth?.profile || ['profile'],
      });
    });

    socket.on('trip:member_updated', (data: any) => {
      logSocket('📩 trip:member_updated', data.userId);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    socket.on('app:update_broadcast', (data: { link: string }) => {
      logSocket('📩 app:update_broadcast', data.link);
      storage.setString('latest_app_update_link', data.link);

      // Invalidate notifications query so the new persistent notification shows up
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });

      showConfirmDialog({
        title: 'New Update Available!',
        message:
          'A new version of the app has been released. Please download it now for the best experience.',
        confirmLabel: 'Download',
        cancelLabel: 'Later',
        onConfirm: () => {
          Linking.openURL(data.link).catch(err =>
            console.error("Couldn't load page", err),
          );
        },
      });
    });

    socket.on('reminder:ping', (data: any) => {
      logSocket('📩 reminder:ping', data.amount);

      // Invalidate notifications query so the ping shows up in the notification list
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });

      Vibration.vibrate([0, 500, 200, 500]); // Haptic/Vibration pattern

      appAlert('Payment Reminder', data.message, [
        { text: 'Okay', style: 'default' },
      ]);
    });

    socket.on('booking:status_updated', (data: any) => {
      logSocket('🏨 booking:status_updated', data?.bookingId, data?.status);
      queryClient.invalidateQueries({
        queryKey: queryKeys.local.travelerBookings,
      });
      if (data?.bookingId) {
        queryClient.invalidateQueries({
          queryKey: queryKeys.local.travelerBookingDetail(data.bookingId),
        });
      }
      queryClient.invalidateQueries({
        queryKey: ['vendor', 'all-inbound-bookings'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor'],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
    });

    socket.on('notification:new', () => {
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.all(),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
    });

    socket.on('inbox:message', (data: any) => {
      logSocket('💬 inbox:message', data?.conversationId);
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'inbox'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      if (data?.conversationId) {
        queryClient.invalidateQueries({
          queryKey: ['local', 'inbox', 'messages', data.conversationId],
        });
      }
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'dashboard'],
      });
    });

    socket.on('inbox:read', (data: any) => {
      logSocket('👁 inbox:read', data?.conversationId);
      queryClient.invalidateQueries({
        queryKey: ['local', 'vendor', 'inbox'],
      });
      queryClient.invalidateQueries({
        queryKey: ['local', 'traveler', 'inbox'],
      });
      if (data?.conversationId) {
        queryClient.invalidateQueries({
          queryKey: ['local', 'inbox', 'messages', data.conversationId],
        });
      }
    });

    // ── Cleanup Listeners ───────────────────────────────────
    return () => {
      socket.off('expense:added');
      socket.off('expense:updated');
      socket.off('expense:deleted');
      socket.off('expense:comment_added');
      socket.off('expense:comment_deleted');
      socket.off('settlement:request');
      socket.off('settlement:completed');
      socket.off('settlement:updated');
      socket.off('invitation:received');
      socket.off('invitation:accepted');
      socket.off('invitation:declined');
      socket.off('trip:updated');
      socket.off('trip:member_joined');
      socket.off('stop:added');
      socket.off('stop:rate_updated');
      socket.off('user:preferences_updated');
      socket.off('trip:member_updated');
      socket.off('app:update_broadcast');
      socket.off('reminder:ping');
      socket.off('booking:status_updated');
      socket.off('notification:new');
      socket.off('inbox:message');
      socket.off('inbox:read');
    };
  }, [socketRef.current?.connected, queryClient]);

  // ============================================================
  // Room Management
  // ============================================================

  const subscribeToTrip = useCallback((tripId: string) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('subscribe:trip', tripId);
      logSocket('📨 Subscribed to trip:', tripId);
    }
  }, []);

  const unsubscribeFromTrip = useCallback((tripId: string) => {
    if (socketRef.current?.connected) {
      socketRef.current.emit('unsubscribe:trip', tripId);
      logSocket('📨 Unsubscribed from trip:', tripId);
    }
  }, []);

  return {
    socket: socketRef.current,
    subscribeToTrip,
    unsubscribeFromTrip,
  };
}
