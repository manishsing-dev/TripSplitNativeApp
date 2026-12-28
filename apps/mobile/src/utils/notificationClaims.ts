import type { QueryClient } from '@tanstack/react-query';
import {
  assertSessionEpoch,
  getSessionEpoch,
  getSyncAccountId,
} from '../db/sessionEpoch';
import {
  notificationKeyMatches,
  type NotificationScope,
} from './notificationReview';

export type ClaimTerminalStatus = 'confirmed' | 'rejected' | 'withdrawn';
export interface ClaimIdentity {
  tripId: string;
  transactionId: string;
  claimId: string;
}
type Closure = { status: ClaimTerminalStatus; resolvedAt: string };

const sessions = new WeakMap<
  QueryClient,
  { epoch: number; closed: Map<string, Closure> }
>();
function closures(client: QueryClient, epoch: number) {
  assertSessionEpoch(epoch);
  let session = sessions.get(client);
  if (!session || session.epoch !== epoch) {
    session = { epoch, closed: new Map() };
    sessions.set(client, session);
  }
  return session.closed;
}

export function isClaimNotification(item: any): boolean {
  return (
    item?.type === 'SETTLEMENT_REQUEST' ||
    (item?.type === 'PAYMENT_REMINDER' && !!item?.data?.claimId) ||
    (Array.isArray(item?.actionButtons) &&
      item.actionButtons.some(
        (button: any) =>
          button?.action === 'confirm_payment' ||
          button?.action === 'reject_payment',
      ))
  );
}

export function notificationClaim(item: any): ClaimIdentity | null {
  const { tripId, transactionId, claimId } = item?.data || {};
  return isClaimNotification(item) &&
    [tripId, transactionId, claimId].every(
      value => typeof value === 'string' && value.trim().length > 0,
    )
    ? { tripId, transactionId, claimId }
    : null;
}
const claimKey = (claim: ClaimIdentity) =>
  JSON.stringify([claim.tripId, claim.transactionId, claim.claimId]);

function terminalStatus(value: unknown): ClaimTerminalStatus | null {
  return value === 'confirmed' || value === 'rejected' || value === 'withdrawn'
    ? value
    : null;
}

export function isCurrentPaymentClaim(
  item: any,
  client: QueryClient,
  epoch = getSessionEpoch(),
): boolean {
  const claim = notificationClaim(item);
  return (
    !!claim &&
    item.isActionable === true &&
    !terminalStatus(item.data?.claimStatus) &&
    !closures(client, epoch).has(claimKey(claim)) &&
    Array.isArray(item.actionButtons) &&
    item.actionButtons.some(
      (button: any) =>
        button?.action === 'confirm_payment' ||
        button?.action === 'reject_payment',
    )
  );
}

export function hasCurrentNotificationClaim(
  data: any,
  claim: ClaimIdentity,
  client: QueryClient,
  epoch = getSessionEpoch(),
): boolean {
  assertSessionEpoch(epoch);
  if (!Array.isArray(data?.notifications)) return false;
  return data.notifications.some((item: any) => {
    const candidate = notificationClaim(item);
    return (
      candidate &&
      claimKey(candidate) === claimKey(claim) &&
      isCurrentPaymentClaim(item, client, epoch)
    );
  });
}

/** Never infer which claim closed from transaction ID alone. Server terminal notices
 * and successful actions with the exact claim identity are the only closure evidence. */
export function reconcileClaimNotifications(
  client: QueryClient,
  data: any,
  epoch = getSessionEpoch(),
  onUnreadClosed?: (id: string) => void,
): any {
  const closed = closures(client, epoch);
  const rows = Array.isArray(data) ? data : data?.notifications;
  if (!Array.isArray(rows)) return data;
  // Learn authoritative terminal rows first, even if the feed contains a duplicate.
  for (const item of rows) {
    const claim = notificationClaim(item);
    const status = terminalStatus(item?.data?.claimStatus);
    if (claim && status && item?.isActionable === false) {
      if (!closed.has(claimKey(claim)))
        closed.set(claimKey(claim), {
          status,
          resolvedAt: item.data.resolvedAt || item.readAt || '',
        });
    }
  }
  let unreadClosed = 0;
  let changed = false;
  const patched = rows.map((item: any) => {
    const claim = notificationClaim(item);
    const resolution = claim && closed.get(claimKey(claim));
    if (!resolution) return item;
    // Preserve the complete authoritative row and its message once received.
    if (
      item.isActionable === false &&
      item.isRead === true &&
      Array.isArray(item.actionButtons) &&
      item.actionButtons.length === 0 &&
      terminalStatus(item.data?.claimStatus) === resolution.status
    )
      return item;
    if (!item.isRead) {
      unreadClosed++;
      const id = item._id || item.notificationId;
      if (typeof id === 'string') onUnreadClosed?.(id);
    }
    changed = true;
    const descriptions = {
      confirmed: ['Payment Confirmed', 'Payment receipt confirmed.'],
      rejected: ['Payment Claim Rejected', 'The payment claim was rejected.'],
      withdrawn: [
        'Withdrawn · Payment Claim Reversed',
        'The payment claim was withdrawn.',
      ],
    };
    const [title, message] = descriptions[resolution.status];
    return {
      ...item,
      title,
      message,
      isActionable: false,
      actionButtons: [],
      isRead: true,
      readAt: item.readAt || resolution.resolvedAt,
      data: {
        ...item.data,
        claimStatus: resolution.status,
        resolvedAt: resolution.resolvedAt,
      },
    };
  });
  if (!changed) return data;
  if (Array.isArray(data)) return patched;
  return {
    ...data,
    notifications: patched,
    ...(typeof data.unreadCount === 'number'
      ? { unreadCount: Math.max(0, data.unreadCount - unreadClosed) }
      : {}),
  };
}

/** Call only after confirmed successful claim action. Cancels pre-action fetches
 * before patching all cached list variants and decrements each unread row once. */
export async function closeKnownNotificationClaim(
  client: QueryClient,
  claim: ClaimIdentity,
  status: ClaimTerminalStatus,
  epoch: number,
  reviewedScope?: NotificationScope,
) {
  assertSessionEpoch(epoch);
  const closed = closures(client, epoch);
  if (!closed.has(claimKey(claim)))
    closed.set(claimKey(claim), {
      status,
      resolvedAt: new Date().toISOString(),
    });
  const owner = getSyncAccountId();
  const matches = (key: readonly unknown[], kind: 'list' | 'unreadCount') => {
    if (reviewedScope) return notificationKeyMatches(key, reviewedScope, kind);
    const tail = key[key.length - 1] as NotificationScope | undefined;
    return (
      !!owner &&
      key[0] === 'notifications' &&
      key[1] === kind &&
      tail?.userId === owner &&
      tail.revision === epoch
    );
  };
  await client.cancelQueries({
    predicate: q =>
      matches(q.queryKey, 'list') || matches(q.queryKey, 'unreadCount'),
  });
  assertSessionEpoch(epoch);
  const unread = new Set<string>();
  client.setQueriesData({ predicate: q => matches(q.queryKey, 'list') }, data =>
    reconcileClaimNotifications(client, data, epoch, id => unread.add(id)),
  );
  if (unread.size)
    client.setQueriesData<number>(
      { predicate: q => matches(q.queryKey, 'unreadCount') },
      old => (typeof old === 'number' ? Math.max(0, old - unread.size) : old),
    );
}
