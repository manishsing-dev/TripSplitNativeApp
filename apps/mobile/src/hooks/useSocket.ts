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
import { trustedUpdateLink } from '../utils/trustedUpdateLink';
import { appLogger } from '../services/logger/appLogger';
import {
  getSessionEpoch,
  hasSyncAccount,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import { onTripRevocation } from '../db/tripRevocation';
import type { ITrip } from '../types/trip.types';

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

type DesiredTrip = { id: string; routeId: string; epoch: number; proof: ITrip };

function activeOwnTrip(proof: ITrip | undefined, tripId: string) {
  const auth = useAuthStore.getState();
  const user = auth.user;
  const ids = new Set(
    [user?._id, user?.firebaseUid, (user as any)?.id].filter(Boolean),
  );
  return (
    auth.isAuthenticated &&
    hasSyncAccount() &&
    proof?._id === tripId &&
    proof.members?.some(
      member => member.isActive === true && ids.has(member.userId),
    )
  );
}

export function useSocket() {
  const socketRef = useRef<Socket | null>(null);
  const desired = useRef(new Map<string, DesiredTrip>());
  const deniedProofs = useRef(new Map<string, ITrip>());
  const sent = useRef(new Set<string>());
  const ownerEpoch = useRef(getSessionEpoch());
  const connectionCycle = useRef(0);
  const blockedToken = useRef<string | null>(null);
  const tokens = useAuthStore(s => s.tokens);
  const signedIn = useAuthStore(s => s.isAuthenticated);
  const accountId = useAuthStore(
    s => s.user?._id || s.user?.firebaseUid || (s.user as any)?.id,
  );
  const queryClient = useQueryClient();

  const currentSocket = useCallback(
    (socket: Socket, epoch: number, token: string) =>
      socketRef.current === socket &&
      epoch === getSessionEpoch() &&
      hasSyncAccount() &&
      useAuthStore.getState().isAuthenticated &&
      useAuthStore.getState().tokens?.accessToken === token &&
      blockedToken.current !== token,
    [],
  );

  const sendRoom = useCallback(
    async (entry: DesiredTrip, socket: Socket, token: string) => {
      const cycle = connectionCycle.current;
      if (
        !socket.connected ||
        !currentSocket(socket, entry.epoch, token) ||
        sent.current.has(entry.id)
      )
        return;
      try {
        // A durable revocation is enforced even before asking the server to join.
        const { tripRepository } =
          require('../repositories/trip.repository') as typeof import('../repositories/trip.repository');
        const canonical = await tripRepository.getCanonicalTripId(entry.id);
        if (canonical && canonical !== entry.id) return;
      } catch (error: any) {
        if (
          error?.statusCode === 403 &&
          desired.current.get(entry.id) === entry
        ) {
          desired.current.delete(entry.id);
          deniedProofs.current.set(entry.id, entry.proof);
        }
        return;
      }
      if (
        cycle !== connectionCycle.current ||
        desired.current.get(entry.id) !== entry ||
        !socket.connected ||
        !currentSocket(socket, entry.epoch, token) ||
        sent.current.has(entry.id) ||
        !activeOwnTrip(entry.proof, entry.id)
      )
        return;
      sent.current.add(entry.id);
      socket.emit('subscribe:trip', entry.id);
    },
    [currentSocket],
  );

  useEffect(
    () =>
      onSyncAccountChange(() => {
        ownerEpoch.current = getSessionEpoch();
        desired.current.clear();
        deniedProofs.current.clear();
        sent.current.clear();
        connectionCycle.current++;
        const socket = socketRef.current;
        socketRef.current = null;
        socket?.removeAllListeners();
        socket?.disconnect();
      }),
    [],
  );

  useEffect(
    () =>
      onTripRevocation(() => {
        for (const [id, entry] of desired.current) {
          const { tripRepository } =
            require('../repositories/trip.repository') as typeof import('../repositories/trip.repository');
          void tripRepository.getCanonicalTripId(id).catch((error: any) => {
            if (
              error?.statusCode !== 403 ||
              entry.epoch !== getSessionEpoch() ||
              desired.current.get(id) !== entry
            )
              return;
            desired.current.delete(id);
            deniedProofs.current.set(id, entry.proof);
            sent.current.delete(id);
            if (socketRef.current?.connected)
              socketRef.current.emit('unsubscribe:trip', id);
          });
        }
      }),
    [],
  );

  useEffect(() => {
    const token = tokens?.accessToken;
    if (
      !token ||
      !signedIn ||
      !hasSyncAccount() ||
      blockedToken.current === token
    )
      return;
    const epoch = getSessionEpoch();
    if (ownerEpoch.current !== epoch) {
      ownerEpoch.current = epoch;
      desired.current.clear();
      deniedProofs.current.clear();
      sent.current.clear();
    }
    const socketUrl = config.API_URL.replace(/\/api\/v1\/?$/, '');
    const socket = io(socketUrl, {
      auth: { token },
      autoConnect: false,
      transports: ['websocket'],
      reconnection: true,
      reconnectionAttempts: 10,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 10000,
    });
    socketRef.current = socket;
    sent.current.clear();
    connectionCycle.current++;

    const current = () => currentSocket(socket, epoch, token);
    // Every event (including callbacks already queued before off/disconnect)
    // must belong to the current socket, token and account epoch.
    const on = (event: string, handler: (...args: any[]) => unknown) => {
      socket.on(event, (...args: any[]) => {
        if (!current()) return;
        const control = [
          'connect',
          'disconnect',
          'connect_error',
          'session:invalidated',
        ].includes(event);
        if (!control && !socket.connected) return;
        const eventCycle = connectionCycle.current;
        const tripId = args[0]?.tripId;
        const requiresTripAccess =
          /^(expense:|settlement:|stop:|trip:(updated|member_|subscribed))/.test(
            event,
          );
        if (requiresTripAccess && typeof tripId === 'string' && tripId) {
          const { tripRepository } =
            require('../repositories/trip.repository') as typeof import('../repositories/trip.repository');
          void tripRepository
            .getCanonicalTripId(tripId)
            .then(() => {
              if (
                current() &&
                socket.connected &&
                eventCycle === connectionCycle.current &&
                !deniedProofs.current.has(tripId)
              )
                void handler(...args);
            })
            .catch(() => {});
          return;
        }
        void handler(...args);
      });
    };

    on('connect', () => {
      sent.current.clear();
      connectionCycle.current++;
      for (const entry of desired.current.values())
        void sendRoom(entry, socket, token);
      // No private replay: fetch current account-level state after reconnect.
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    });
    on('disconnect', () => {
      sent.current.clear();
      connectionCycle.current++;
    });

    let refreshPending = false;
    const stopSession = (reason: 'expired' | 'revoked' | 'blocked') => {
      if (!current()) return;
      blockedToken.current = token;
      socket.disconnect();
      sent.current.clear();
      connectionCycle.current++;
      // The canonical HTTP client owns recovery and the exact-account boundary.
      const { apiClient } =
        require('../services/api/client') as typeof import('../services/api/client');
      if (reason === 'revoked') {
        apiClient.invalidateSocketSession(token, epoch);
        return;
      }
      if (reason === 'blocked' || refreshPending) return;
      refreshPending = true;
      void apiClient.refreshSocketSession(token, epoch).catch(() => {});
    };
    on('session:invalidated', (data: { reason?: string }) => {
      if (data?.reason === 'expired') stopSession('expired');
      else if (data?.reason === 'revoked') stopSession('revoked');
    });
    on('connect_error', (error: Error) => {
      const message = String(error?.message || '').toLowerCase();
      if (message.includes('jwt expired') || message.includes('token expired'))
        stopSession('expired');
      else if (
        message.includes('revoked') ||
        message.includes('session has expired')
      )
        stopSession('revoked');
      else if (
        message.includes('invalid authentication token') ||
        message.includes('authentication token required') ||
        message.includes('unauthorized')
      )
        stopSession('blocked');
    });
    on('trip:subscribed', (data: { tripId?: string }) => {
      const id = data?.tripId;
      const entry = id && desired.current.get(id);
      if (!id || !entry || !sent.current.has(id)) return;
      // Only server-acknowledged rooms are refreshed. HTTP reads also enforce membership.
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(entry.routeId),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.byTrip(id),
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.settlements.detail(id),
      });
    });
    on('trip:subscription_denied', (data: { tripId?: string }) => {
      const id = data?.tripId;
      const entry = id && desired.current.get(id);
      if (!id || !entry) return;
      desired.current.delete(id);
      deniedProofs.current.set(id, entry.proof);
      sent.current.delete(id);
      // Evict the visible stale trip without treating a socket packet as
      // reauthorization. A fresh member-guarded HTTP detail is required.
      void queryClient.resetQueries({
        queryKey: queryKeys.trips.detail(entry.routeId),
      });
      void queryClient.resetQueries({ queryKey: queryKeys.trips.summary(id) });
      void queryClient.resetQueries({
        queryKey: queryKeys.expenses.byTrip(id),
      });
      void queryClient.resetQueries({
        queryKey: queryKeys.settlements.detail(id),
      });
    });

    // ── Expense Events ──────────────────────────────────────
    on('expense:added', (data: ExpenseEvent) => {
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

    on('expense:updated', (data: ExpenseEvent) => {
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

    on('expense:deleted', (data: ExpenseEvent) => {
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

    on('expense:comment_added', (data: any) => {
      logSocket('📩 expense:comment_added', data.title, data.authorName);
      // Instantly refresh the specific expense's details to show the new comment
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(data.expenseId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all }); // Update lists if they show comment counts

      // We do not show an intrusive alert here because the user will get a notification,
      // and if they are on the screen, they will see it pop up. We can just invalidate cache.
    });

    on('expense:comment_deleted', (data: any) => {
      logSocket('📩 expense:comment_deleted', data.title);
      queryClient.invalidateQueries({
        queryKey: queryKeys.expenses.detail(data.expenseId),
      });
      queryClient.invalidateQueries({ queryKey: queryKeys.expenses.all });
    });

    // ── Settlement Events ───────────────────────────────────
    on('settlement:request', (data: SettlementEvent) => {
      logSocket('📩 settlement:request', data.amount, data.currency);
      queryClient.invalidateQueries({
        queryKey: queryKeys.settlements.detail(data.tripId),
      });
      appAlert(
        'Settlement Request',
        `${data.fromName || 'Someone'} requests ${data.amount} ${data.currency}`,
      );
    });

    on('settlement:completed', (data: SettlementEvent) => {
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
    on(
      'settlement:updated',
      async (data: { tripId?: string; action?: string }) => {
        const eventCycle = connectionCycle.current;
        if (
          listenerEpoch !== getSessionEpoch() ||
          !current() ||
          !socket.connected
        )
          return;
        await Promise.all([
          queryClient.cancelQueries({ queryKey: ['notifications'] }),
          queryClient.cancelQueries({ queryKey: ['settlements'] }),
        ]);
        if (
          listenerEpoch !== getSessionEpoch() ||
          !current() ||
          !socket.connected ||
          eventCycle !== connectionCycle.current
        )
          return;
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
    on('invitation:received', (data: InvitationEvent) => {
      logSocket('📩 invitation:received', data.tripTitle);
      queryClient.invalidateQueries({ queryKey: ['invitations', 'pending'] });
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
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

    on('invitation:accepted', (data: InvitationEvent) => {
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

    on('invitation:declined', (data: InvitationEvent) => {
      logSocket('📩 invitation:declined', data.userName);
      queryClient.invalidateQueries({ queryKey: ['invitations'] });

      appAlert(
        'Invitation Declined ❌',
        `${data.userName || 'Someone'} declined your invitation to "${data.tripTitle}"`,
      );
    });

    // ── Trip Events ─────────────────────────────────────────
    on('trip:updated', (data: any) => {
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

    on('trip:member_joined', (data: any) => {
      logSocket('📩 trip:member_joined', data.joinerName);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    // ── Stop Events ─────────────────────────────────────────
    on('stop:added', (data: StopEvent) => {
      logSocket('📩 stop:added', data.stopName);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.summary(data.tripId),
      });
    });

    on('stop:rate_updated', (data: any) => {
      logSocket('📩 stop:rate_updated', data.stopName, data.newRate);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    // ── Global App Events ───────────────────────────────────
    on('user:preferences_updated', (data: any) => {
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

    on('trip:member_updated', (data: any) => {
      logSocket('📩 trip:member_updated', data.userId);
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.members(data.tripId),
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(data.tripId),
      });
    });

    on('app:update_broadcast', (data: { link: string }) => {
      const link = trustedUpdateLink(data?.link);
      // Broadcasts may be notice-only; untrusted links must never reach storage or Linking.
      if (link) storage.setString('latest_app_update_link', link);

      // Invalidate notifications query so the new persistent notification shows up
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });

      if (!link) return;
      const broadcastCycle = connectionCycle.current;
      showConfirmDialog({
        title: 'New Update Available!',
        message:
          'A new version of the app has been released. Please download it now for the best experience.',
        confirmLabel: 'Download',
        cancelLabel: 'Later',
        onConfirm: () => {
          if (
            !current() ||
            !socket.connected ||
            broadcastCycle !== connectionCycle.current
          )
            return;
          void Linking.openURL(link).catch(() => {});
        },
      });
    });

    on('reminder:ping', (data: any) => {
      logSocket('📩 reminder:ping', data.amount);

      // Invalidate notifications query so the ping shows up in the notification list
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });

      Vibration.vibrate([0, 500, 200, 500]); // Haptic/Vibration pattern

      appAlert('Payment Reminder', data.message, [
        { text: 'Okay', style: 'default' },
      ]);
    });

    on('booking:status_updated', (data: any) => {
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
        queryKey: ['notifications', 'list'],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
    });

    on('notification:new', () => {
      queryClient.invalidateQueries({
        queryKey: ['notifications', 'list'],
      });
      queryClient.invalidateQueries({
        queryKey: queryKeys.notifications.unreadCount,
      });
    });

    on('inbox:message', (data: any) => {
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

    on('inbox:read', (data: any) => {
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

    socket.connect();
    return () => {
      if (socketRef.current === socket) socketRef.current = null;
      socket.removeAllListeners();
      socket.disconnect();
      sent.current.clear();
      connectionCycle.current++;
    };
  }, [
    tokens?.accessToken,
    signedIn,
    accountId,
    queryClient,
    currentSocket,
    sendRoom,
  ]);

  const subscribeToTrip = useCallback(
    (tripId: string, proof?: ITrip, routeId = tripId) => {
      if (!proof || !activeOwnTrip(proof, tripId)) return;
      const epoch = getSessionEpoch();
      if (deniedProofs.current.get(tripId) === proof) return;
      deniedProofs.current.delete(tripId);
      const previous = desired.current.get(tripId);
      if (
        previous?.epoch === epoch &&
        previous.proof === proof &&
        previous.routeId === routeId
      )
        return;
      const entry = { id: tripId, routeId, epoch, proof };
      desired.current.set(tripId, entry);
      const socket = socketRef.current;
      const token = useAuthStore.getState().tokens?.accessToken;
      if (socket && token) void sendRoom(entry, socket, token);
    },
    [sendRoom],
  );

  const unsubscribeFromTrip = useCallback((tripId: string) => {
    desired.current.delete(tripId);
    sent.current.delete(tripId);
    if (socketRef.current?.connected)
      socketRef.current.emit('unsubscribe:trip', tripId);
  }, []);

  return { socket: socketRef.current, subscribeToTrip, unsubscribeFromTrip };
}
