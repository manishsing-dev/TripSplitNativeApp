import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import { queryKeys } from '../hooks/queryKeys';
import { currentNotificationScope } from '../hooks/useNotifications';
import {
  notificationListKey,
  notificationUnreadKey,
} from '../utils/notificationReview';
const scopedList = (filters?: Record<string, unknown>) =>
  notificationListKey(currentNotificationScope(), {
    page: 1,
    limit: 50,
    ...filters,
  });
const scopedUnread = () => notificationUnreadKey(currentNotificationScope());
import { useNotifications, useUnreadCount } from '../hooks/useNotifications';
import {
  useRejectPayment,
  useRevertPayment,
  applyCommittedSettlement,
} from '../hooks/useSettlements';
import { notificationsApi, settlementsApi } from '../services/api';
import {
  closeKnownNotificationClaim,
  isCurrentPaymentClaim,
  hasCurrentNotificationClaim,
  reconcileClaimNotifications,
} from '../utils/notificationClaims';
import {
  canRevertSettlement,
  reviewedActorRevertTransaction,
  isOutstandingSettlement,
} from '../utils/settlementState';

jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN', regionRevision: 0 };
  return {
    useRegionStore: Object.assign((selector: any) => selector(state), {
      getState: () => state,
    }),
  };
});
jest.mock('../services/api', () => ({
  notificationsApi: { getNotifications: jest.fn(), getUnreadCount: jest.fn() },
  settlementsApi: { rejectPayment: jest.fn(), revertPayment: jest.fn() },
}));
jest.mock('../utils/toast', () => ({
  showToast: { info: jest.fn(), success: jest.fn(), fromError: jest.fn() },
}));
jest.mock('../repositories/settlement.repository', () => ({}));

const tripId = 'aaaaaaaaaaaaaaaaaaaaaaaa';
const claim = { tripId, transactionId: 'txn-1', claimId: 'claim-first' };
const active = (claimId: string, id: string) => ({
  _id: id,
  userId: 'alice',
  createdAt: '2026-12-26T10:00:00Z',
  type: 'SETTLEMENT_REQUEST',
  title: 'Payment claim',
  message: 'Check receipt',
  data: { ...claim, claimId },
  isRead: false,
  isActionable: true,
  actionButtons: [
    { action: 'confirm_payment', label: 'Confirm' },
    { action: 'reject_payment', label: 'Reject' },
  ],
});
const old = active('claim-first', 'old-notification');
const newer = active('claim-second', 'new-notification');
const other = {
  ...active('claim-other', 'unrelated'),
  data: { tripId, transactionId: 'txn-2', claimId: 'claim-other' },
};
const list = (...notifications: any[]) => ({
  notifications,
  unreadCount: notifications.filter(n => !n.isRead).length,
  pagination: {
    total: notifications.length,
    page: 1,
    limit: 50,
    pages: notifications.length ? 1 : 0,
    hasMore: false,
  },
});
const client = createTestQueryClient({
  defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  bindSyncAccount('alice', true);
  jest.resetAllMocks();
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('WAK-13 withdrawal closes only the exact original claim, masks later stale fetches, and preserves new claim and unread count', async () => {
  const withdrawn = {
    ...old,
    title: 'Withdrawn · Payment Claim Reversed ↺',
    data: {
      ...old.data,
      claimStatus: 'withdrawn',
      resolvedAt: '2026-12-26T00:00:00Z',
    },
    isRead: true,
    isActionable: false,
    actionButtons: [],
  };
  jest
    .mocked(notificationsApi.getNotifications)
    .mockResolvedValueOnce({
      success: true,
      data: list(withdrawn, newer, other),
    } as any)
    .mockResolvedValueOnce({
      success: true,
      data: list(old, newer, other),
    } as any);
  const { result } = renderHook(() => useNotifications(), { wrapper });
  await waitFor(() =>
    expect(result.current.data?.notifications[0]?.title).toBe(withdrawn.title),
  );
  expect(result.current.data?.unreadCount).toBe(2);
  await act(async () => {
    const fresh = await result.current.refetch();
    expect(fresh.data?.unreadCount).toBe(2);
  });
  const resolved = reconcileClaimNotifications(client, list(old, newer, other));
  expect(resolved.notifications[0]).toMatchObject({
    isRead: true,
    isActionable: false,
    actionButtons: [],
    data: { claimStatus: 'withdrawn' },
  });
  expect(isCurrentPaymentClaim(resolved.notifications[0], client)).toBe(false);
  expect(isCurrentPaymentClaim(resolved.notifications[1], client)).toBe(true);
  expect(isCurrentPaymentClaim(resolved.notifications[2], client)).toBe(true);
});

it('WAK-13 a successful rejection prevents a pre-action in-flight list read from restoring buttons and decrements unread once across variants', async () => {
  const keys = [scopedList(), scopedList({ type: 'SETTLEMENT_REQUEST' })];
  for (const key of keys) client.setQueryData(key, list(old, newer, other));
  client.setQueryData(scopedUnread(), 3);
  let complete!: (value: any) => void;
  let started!: () => void;
  const began = new Promise<void>(resolve => {
    started = resolve;
  });
  const delayed = client
    .fetchQuery({
      queryKey: keys[0],
      staleTime: 0,
      queryFn: () =>
        new Promise(resolve => {
          complete = resolve;
          started();
        }),
    })
    .catch(() => undefined);
  await began;
  jest.mocked(settlementsApi.rejectPayment).mockResolvedValueOnce({
    success: true,
    data: {
      settlement: {
        tripId,
        baseCurrency: 'INR',
        isStale: false,
        transactions: [
          {
            _id: 'txn-1',
            status: 'pending',
            amountBase: 270,
            baseCurrency: 'INR',
            from: 'alice',
            to: 'bob',
          },
        ],
      },
    },
  } as any);
  const { result } = renderHook(() => useRejectPayment(), { wrapper });
  await act(async () => {
    await result.current.mutateAsync({
      ...claim,
      reason: 'Synthetic receipt absent',
    });
  });
  complete(list(old, newer, other));
  await delayed;
  for (const key of keys) {
    const data = client.getQueryData<any>(key);
    expect(data.unreadCount).toBe(2);
    expect(isCurrentPaymentClaim(data.notifications[0], client)).toBe(false);
    expect(data.notifications[0].data.claimStatus).toBe('rejected');
    expect(isCurrentPaymentClaim(data.notifications[1], client)).toBe(true);
    expect(isCurrentPaymentClaim(data.notifications[2], client)).toBe(true);
  }
  expect(client.getQueryData(scopedUnread())).toBe(2);
  await closeKnownNotificationClaim(
    client,
    claim,
    'rejected',
    getSessionEpoch(),
  );
  expect(client.getQueryData(scopedUnread())).toBe(2);
  expect(settlementsApi.rejectPayment).toHaveBeenCalledWith(
    tripId,
    'txn-1',
    'Synthetic receipt absent',
    'claim-first',
  );
});

it('does not treat a failed claim action as confirmed resolution', async () => {
  client.setQueryData(scopedList(), list(old, newer));
  jest
    .mocked(settlementsApi.rejectPayment)
    .mockResolvedValueOnce({ success: false, message: 'Unavailable' } as any);
  const { result } = renderHook(() => useRejectPayment(), { wrapper });
  await act(async () => {
    await expect(
      result.current.mutateAsync({ ...claim, reason: 'Synthetic' }),
    ).rejects.toThrow('Unavailable');
  });
  expect(isCurrentPaymentClaim(old, client)).toBe(true);
  expect(client.getQueryData<any>(scopedList()).unreadCount).toBe(2);
});

it('does not carry exact claim closures or delayed unread count into another account', async () => {
  await closeKnownNotificationClaim(
    client,
    claim,
    'confirmed',
    getSessionEpoch(),
  );
  expect(isCurrentPaymentClaim(old, client)).toBe(false);
  jest
    .mocked(notificationsApi.getUnreadCount)
    .mockImplementationOnce(async () => {
      bindSyncAccount('bob');
      return { success: true, data: { unreadCount: 73 } } as any;
    });
  const { result } = renderHook(() => useUnreadCount(), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(isCurrentPaymentClaim(old, client)).toBe(true);
});

it('blocks a stale press after authoritative feed now contains only the replacement claim', () => {
  expect(hasCurrentNotificationClaim(list(newer, other), claim, client)).toBe(
    false,
  );
  expect(
    hasCurrentNotificationClaim(list(newer, other), newer.data, client),
  ).toBe(true);
  expect(
    hasCurrentNotificationClaim(
      list({
        ...old,
        data: { ...old.data, transactionId: 'different-transaction' },
      }),
      claim,
      client,
    ),
  ).toBe(false);
});
it('rejects absent claim IDs and unverified terminal payment notifications', () => {
  expect(
    isCurrentPaymentClaim(
      { ...old, data: { tripId, transactionId: 'txn-1' } },
      client,
    ),
  ).toBe(false);
  expect(isCurrentPaymentClaim({ ...old, isActionable: false }, client)).toBe(
    false,
  );
  expect(
    isCurrentPaymentClaim(
      { ...old, data: { ...old.data, claimStatus: 'withdrawn' } },
      client,
    ),
  ).toBe(false);
});

it('WAK-02 / WAK-10 keeps confirmed historical amounts out of outstanding, keeps pending residual/rejected, and disallows confirmed reverts', async () => {
  const transactions = [
    { _id: 'settled', status: 'confirmed', amountBase: 900 },
    { _id: 'residual', status: 'pending', amountBase: 270 },
    { _id: 'sent', status: 'initiated', amountBase: 125 },
    { _id: 'rejected', status: 'rejected', amountBase: 5 },
    { _id: 'disputed', status: 'disputed', amountBase: 10 },
  ].map(t => ({ ...t, from: 'alice', to: 'bob', baseCurrency: 'INR' }));
  expect(transactions.filter(isOutstandingSettlement).map(t => t._id)).toEqual([
    'residual',
    'sent',
    'rejected',
    'disputed',
  ]);
  expect(
    transactions
      .filter(isOutstandingSettlement)
      .reduce((sum, t) => sum + t.amountBase, 0),
  ).toBe(410);
  expect(
    transactions.filter(t => canRevertSettlement(t.status)).map(t => t._id),
  ).toEqual(['sent', 'disputed']);
  await applyCommittedSettlement(
    client,
    tripId,
    {
      settlement: { tripId, baseCurrency: 'INR', isStale: false, transactions },
    },
    getSessionEpoch(),
  );
  expect(
    client.getQueryData<any>(queryKeys.settlements.detail(tripId)).settlement
      .transactions,
  ).toEqual(transactions);
});

it('WAK-UPI-01 only an exact payer may withdraw a reported claim', () => {
  const tx = {
    from: 'alice',
    to: 'bob',
    status: 'initiated',
    claimId: 'claim_test',
    version: 4,
  };
  const payer = new Set(['alice']);
  const recipient = new Set(['bob']);
  const observer = new Set(['trip-admin']);
  expect(reviewedActorRevertTransaction(tx, payer)).toEqual({
    claimId: 'claim_test',
    version: 4,
  });
  expect(reviewedActorRevertTransaction(tx, recipient)).toBeNull();
  expect(reviewedActorRevertTransaction(tx, observer)).toBeNull();
  expect(
    reviewedActorRevertTransaction({ ...tx, status: 'disputed' }, recipient),
  ).toBeNull();
  expect(
    reviewedActorRevertTransaction(
      { ...tx, status: 'initiated', claimId: null },
      recipient,
    ),
  ).toBeNull();
  expect(
    reviewedActorRevertTransaction(
      { ...tx, status: 'disputed', claimId: null },
      recipient,
    ),
  ).toEqual({ claimId: null, version: 4 });
  expect(
    reviewedActorRevertTransaction(
      { ...tx, status: 'disputed', claimId: 'legacy' },
      recipient,
    ),
  ).toBeNull();
});

it('WAK-13 never relabels an exact terminal withdrawn claim from a contradictory stale terminal response', () => {
  const withdrawn = {
    ...old,
    isRead: true,
    isActionable: false,
    actionButtons: [],
    data: {
      ...old.data,
      claimStatus: 'withdrawn',
      resolvedAt: '2026-12-26T00:00:00Z',
    },
  };
  reconcileClaimNotifications(client, list(withdrawn, newer));
  const contradiction = {
    ...withdrawn,
    data: { ...withdrawn.data, claimStatus: 'confirmed' },
  };
  const patched = reconcileClaimNotifications(
    client,
    list(contradiction, newer),
  );
  expect(patched.notifications[0]).toMatchObject({
    isActionable: false,
    actionButtons: [],
    data: { claimStatus: 'withdrawn' },
  });
  expect(isCurrentPaymentClaim(patched.notifications[1], client)).toBe(true);
});

it('WAK13 reviewed reversal closes only committed exact nonnull claim, mismatch is not inferred', async () => {
  client.setQueryData(scopedList(), list(old, newer));
  client.setQueryData(scopedUnread(), 2);
  const reviewed = { ...claim, version: 5 };
  const answer = {
    success: true,
    data: {
      closedClaimId: 'claim-first',
      settlement: {
        tripId,
        baseCurrency: 'INR',
        isStale: false,
        transactions: [
          {
            _id: 'txn-1',
            from: 'alice',
            to: 'bob',
            amountBase: 270,
            status: 'pending',
            baseCurrency: 'INR',
          },
        ],
      },
    },
  };
  jest.mocked(settlementsApi.revertPayment).mockResolvedValueOnce({
    ...answer,
    data: { ...answer.data, closedClaimId: 'claim-second' },
  } as any);
  const { result } = renderHook(() => useRevertPayment(), { wrapper });
  await act(async () => {
    await expect(result.current.mutateAsync(reviewed)).rejects.toThrow(
      'Review',
    );
  });
  expect(isCurrentPaymentClaim(old, client)).toBe(true);
  expect(isCurrentPaymentClaim(newer, client)).toBe(true);
  jest
    .mocked(settlementsApi.revertPayment)
    .mockResolvedValueOnce(answer as any);
  await act(async () => {
    await result.current.mutateAsync(reviewed);
  });
  expect(settlementsApi.revertPayment).toHaveBeenLastCalledWith(
    tripId,
    'txn-1',
    { claimId: 'claim-first', version: 5 },
    undefined,
  );
  const rows = client.getQueryData<any>(scopedList()).notifications;
  expect(rows[0]).toMatchObject({
    isActionable: false,
    data: { claimStatus: 'withdrawn' },
  });
  expect(isCurrentPaymentClaim(rows[1], client)).toBe(true);
  expect(client.getQueryData(scopedUnread())).toBe(1);
});
