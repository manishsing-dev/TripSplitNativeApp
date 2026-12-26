import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import {
  notifyTripRevocation,
  tripRevocationKey,
  withTripAccessLock,
} from '../db/tripRevocation';
import { reauthorizeRevokedTrip } from '../services/tripMembershipReauthorization';
import { syncPullContinuationKey } from '../db/syncPullContinuation';
import { useTrip } from '../hooks/useTrips';

const mockMetadata = new Map<string, string>();
const mockDb = {
  getSyncMetadata: jest.fn(
    async (key: string) => mockMetadata.get(key) || null,
  ),
  setSyncMetadata: jest.fn(async (key: string, value: string) => {
    mockMetadata.set(key, value);
  }),
  deleteTrip: jest.fn(),
  deleteExpense: jest.fn(),
  removeSyncQueueItem: jest.fn(),
};
jest.mock('../db', () => ({ getLocalDatabase: () => mockDb }));
const mockGetRaw = jest.fn();
const mockClearCache = jest.fn();
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: { getRaw: (...args: any[]) => mockGetRaw(...args) },
  clearApiResponseCache: () => mockClearCache(),
}));
const mockAuth = {
  isAuthenticated: true,
  user: { _id: 'alice', firebaseUid: 'alice-fb' },
};
jest.mock('../stores/auth.store', () => ({
  useAuthStore: { getState: () => mockAuth },
}));
const mockGetTrip = jest.fn();
jest.mock('../services/api', () => ({
  tripsApi: { getTrip: (...args: any[]) => mockGetTrip(...args) },
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getCanonicalTripId: jest.fn(async () => {
      throw Object.assign(new Error('revoked'), { statusCode: 403 });
    }),
    reconcileServerTrips: jest.fn(),
  },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: { hasFinancialConflict: jest.fn(async () => false) },
}));
jest.mock('../sync/syncEngine', () => ({ syncEngine: {} }));
jest.mock('../utils/toast', () => ({ showToast: {} }));

const target = 'trip-a';
const key = tripRevocationKey(target);
const marker = JSON.stringify({ expenseIds: ['draft-a'] });
const active = {
  userId: 'alice',
  isActive: true,
  joinedAt: '2026-12-26T12:00:00.000Z',
};
const fresh = { _id: target, title: 'Fresh server trip', members: [active] };
const response = (trip: any = fresh, status = 200, success = true) => ({
  status,
  data: { success, data: { trip } },
});

beforeEach(() => {
  jest.clearAllMocks();
  mockGetRaw.mockReset();
  mockMetadata.clear();
  mockMetadata.set(key, marker);
  mockMetadata.set(
    `last_sync_timestamp_trip_${target}`,
    '2026-12-26T12:00:00.000Z',
  );
  mockMetadata.set('last_sync_timestamp', '2026-12-26T13:00:00.000Z');
  mockMetadata.set(syncPullContinuationKey(), 'global-progress');
  mockMetadata.set(syncPullContinuationKey(target), 'target-progress');
  mockMetadata.set(syncPullContinuationKey('other'), 'other-progress');
  mockAuth.isAuthenticated = true;
  mockAuth.user = { _id: 'alice', firebaseUid: 'alice-fb' };
  bindSyncAccount('alice', true);
});
afterEach(() => bindSyncAccount(null));

it('clears only the matching durable marker after a new uncached member-guarded 200, retaining drafts', async () => {
  mockGetRaw.mockResolvedValueOnce(response());
  await expect(reauthorizeRevokedTrip(target)).resolves.toEqual(fresh);
  expect(mockMetadata.get(key)).toBe('');
  expect(mockMetadata.get(`last_sync_timestamp_trip_${target}`)).toBe('');
  expect(mockMetadata.get('last_sync_timestamp')).toBe(
    '2026-12-26T13:00:00.000Z',
  );
  expect(mockMetadata.get(syncPullContinuationKey())).toBe('');
  expect(mockMetadata.get(syncPullContinuationKey(target))).toBe('');
  expect(mockMetadata.get(syncPullContinuationKey('other'))).toBe(
    'other-progress',
  );
  expect(mockDb.setSyncMetadata.mock.calls.map(([key]) => key)).toEqual([
    syncPullContinuationKey(),
    syncPullContinuationKey(target),
    `last_sync_timestamp_trip_${target}`,
    key,
  ]);
  expect(mockGetRaw).toHaveBeenCalledWith(
    '/trips/trip-a',
    expect.objectContaining({
      _skipEtagCache: true,
      headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
      params: { _membership_check: expect.any(String) },
    }),
  );
  expect(mockDb.getSyncMetadata.mock.invocationCallOrder[0]).toBeLessThan(
    mockGetRaw.mock.invocationCallOrder[0],
  );
  expect(mockGetRaw.mock.invocationCallOrder[0]).toBeLessThan(
    mockDb.setSyncMetadata.mock.invocationCallOrder[0],
  );
  expect(mockDb.deleteTrip).not.toHaveBeenCalled();
  expect(mockDb.deleteExpense).not.toHaveBeenCalled();
  expect(mockDb.removeSyncQueueItem).not.toHaveBeenCalled();
});

it.each([
  response(fresh, 304),
  response({ ...fresh, _id: 'wrong' }),
  response({ ...fresh, members: [{ ...active, userId: 'bob' }] }),
  response({ ...fresh, members: [{ ...active, isActive: false }] }),
  response({ ...fresh, members: [{ ...active, joinedAt: 'invalid' }] }),
  response(fresh, 200, false),
])(
  'does not clear on 304, wrong/inactive member, invalid membership metadata, or unsuccessful response',
  async candidate => {
    mockGetRaw.mockResolvedValueOnce(candidate);
    await expect(reauthorizeRevokedTrip(target)).rejects.toMatchObject({
      statusCode: 403,
    });
    expect(mockMetadata.get(key)).toBe(marker);
    expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();
  },
);

it('does not reauthorize an unmarked or unauthenticated trip from a normal read', async () => {
  await expect(reauthorizeRevokedTrip('other')).resolves.toBeNull();
  mockAuth.isAuthenticated = false;
  await expect(reauthorizeRevokedTrip(target)).resolves.toBeNull();
  expect(mockGetRaw).not.toHaveBeenCalled();
});

it('rejects a delayed old-account response and a newer revocation received before confirmation completes', async () => {
  let complete!: (value: any) => void;
  mockGetRaw.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  const old = reauthorizeRevokedTrip(target);
  await waitFor(() => expect(complete).toBeDefined());
  bindSyncAccount('bob');
  mockAuth.user = { _id: 'bob', firebaseUid: 'bob-fb' };
  complete(response());
  await expect(old).rejects.toThrow('Offline account changed');
  expect(mockDb.setSyncMetadata).not.toHaveBeenCalled();

  bindSyncAccount('alice');
  mockAuth.user = { _id: 'alice', firebaseUid: 'alice-fb' };
  let complete2!: (value: any) => void;
  mockGetRaw.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete2 = resolve;
      }),
  );
  const pending = reauthorizeRevokedTrip(target);
  await waitFor(() => expect(complete2).toBeDefined());
  await withTripAccessLock(getSessionEpoch(), target, async () =>
    notifyTripRevocation(),
  );
  complete2(response());
  await expect(pending).rejects.toMatchObject({ statusCode: 403 });
  expect(mockMetadata.get(key)).toBe(marker);
});

it('allows explicit trip detail to return the freshly authorized server state instead of old offline data', async () => {
  mockGetRaw.mockResolvedValueOnce(response());
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useTrip(target), { wrapper });
  await waitFor(() => expect(result.current.data).toEqual(fresh));
  expect(mockGetTrip).not.toHaveBeenCalled();
  expect(mockMetadata.get(key)).toBe('');
});
