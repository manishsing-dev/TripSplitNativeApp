import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { useTrip } from '../hooks/useTrips';
import { bindSyncAccount } from '../db/sessionEpoch';
import { queryKeys } from '../hooks/queryKeys';
import { tripsApi } from '../services/api';
import { tripRepository } from '../repositories/trip.repository';

jest.mock('../services/api', () => ({ tripsApi: { getTrip: jest.fn() } }));
jest.mock('../utils/toast', () => ({}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: { hasFinancialConflict: jest.fn(async () => false) },
}));
jest.mock('../sync/syncEngine', () => ({}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getCanonicalTripId: async () => 'server-trip',
    reconcileServerTrips: jest.fn(async () => {}),
    getLocalTripById: jest.fn(async () => ({
      rawJson: JSON.stringify({ title: 'Offline trip', stops: [{}] }),
    })),
  },
}));

const get = jest.mocked(tripsApi.getTrip);
const client = createTestQueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 120000, networkMode: 'offlineFirst' },
  },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const openDetail = () => renderHook(() => useTrip('local-trip'), { wrapper });
beforeEach(() => {
  bindSyncAccount('alice', true);
  jest.clearAllMocks();
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it.each([false, true])(
  'shares the detail observer with planner, offline=%s',
  async offline => {
    if (offline) get.mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
    else
      get.mockResolvedValueOnce({
        data: { trip: { title: 'Online trip' } },
      } as any);
    const detail = openDetail();
    await waitFor(() =>
      expect(detail.result.current.data?.title).toBe(
        offline ? 'Offline trip' : 'Online trip',
      ),
    );
    const planner = openDetail();
    expect(planner.result.current.data).toBe(detail.result.current.data);
    expect(get).toHaveBeenCalledTimes(1);
    expect(get).toHaveBeenCalledWith('server-trip');
    expect(
      client
        .getQueryCache()
        .getAll()
        .map(q => q.queryKey),
    ).toEqual([queryKeys.trips.detail('local-trip')]);
    get.mockRejectedValueOnce({ response: { status: 403 } });
    await act(async () => {
      await planner.result.current.refetch();
    });
    await waitFor(() => expect(detail.result.current.data).toBeNull());
    expect(tripRepository.getLocalTripById).toHaveBeenCalledTimes(
      offline ? 1 : 0,
    );
  },
  30000,
);

it('ignores a response after the account changes', async () => {
  get.mockImplementationOnce(async () => {
    bindSyncAccount('bob');
    return { data: { trip: { title: 'Alice only' } } } as any;
  });
  const detail = openDetail();
  await waitFor(() => expect(detail.result.current.data).toBeNull());
  expect(tripRepository.reconcileServerTrips).not.toHaveBeenCalled();
  expect(tripRepository.getLocalTripById).not.toHaveBeenCalled();
});
