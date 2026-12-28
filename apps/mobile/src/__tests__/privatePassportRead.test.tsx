import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { usePrivateTripPassport, useTripStory } from '../hooks/useTrips';
import { tripsApi } from '../services/api';
import { tripRepository } from '../repositories/trip.repository';
import { useRegionStore } from '../stores/region.store';

let mockUser: any = { _id: 'alice' };
const mockState = () => ({ user: mockUser, isAuthenticated: !!mockUser });
jest.mock('../stores/auth.store', () => ({
  useAuthStore: (select: any) => select(mockState()),
}));
jest.mock('../stores/region.store', () => {
  const { create } = require('zustand');
  return {
    useRegionStore: create(() => ({ regionCode: 'IN', regionRevision: 0 })),
  };
});
jest.mock('../services/api', () => ({
  tripsApi: { getTrip: jest.fn(), getTripStory: jest.fn() },
}));
jest.mock('../utils/toast', () => ({}));
jest.mock('../sync/syncEngine', () => ({}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: { getLocalTripById: jest.fn() },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {},
}));
const client = createTestQueryClient();
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const syntheticTrip = {
  _id: 'trip-qa',
  createdBy: 'alice',
  title: 'Alice fictional route',
  status: 'completed',
  members: [{ userId: 'alice', isActive: true }],
  stops: [{ name: 'Safe stop', notes: 'private test canary' }],
  photo: 'fictional private URL',
};

beforeEach(() => {
  client.clear();
  mockUser = { _id: 'alice' };
  useRegionStore.setState({ regionCode: 'IN', regionRevision: 0 });
  bindSyncAccount('alice', true);
  jest.clearAllMocks();
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('only accepts fresh authorized route data, never offline fallback after a denial', async () => {
  jest.mocked(tripsApi.getTrip).mockResolvedValueOnce({
    success: true,
    data: { trip: syntheticTrip },
  } as any);
  const { result } = renderHook(() => usePrivateTripPassport('trip-qa'), {
    wrapper,
  });
  await waitFor(() =>
    expect(result.current.passport?.title).toBe('Alice fictional route'),
  );
  expect(JSON.stringify(result.current.passport)).not.toContain(
    'private test canary',
  );
  expect(JSON.stringify(result.current.passport)).not.toContain(
    'fictional private URL',
  );
  jest.mocked(tripsApi.getTrip).mockRejectedValueOnce({ statusCode: 403 });
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.isUnavailable).toBe(true));
  expect(result.current.passport).toBeNull();
  expect(tripRepository.getLocalTripById).not.toHaveBeenCalled();
});

it('discards a delayed previous-account response and never fetches with mismatched owner', async () => {
  let release: (value: any) => void = () => {};
  jest.mocked(tripsApi.getTrip).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  const { result, rerender } = renderHook(
    () => usePrivateTripPassport('trip-qa'),
    { wrapper },
  );
  await waitFor(() => expect(tripsApi.getTrip).toHaveBeenCalledTimes(1));
  await act(async () => {
    mockUser = { _id: 'bob' };
    rerender({});
    release({ success: true, data: { trip: syntheticTrip } });
  });
  expect(result.current.passport).toBeNull();
  expect(tripsApi.getTrip).toHaveBeenCalledTimes(1);
  jest.mocked(tripsApi.getTrip).mockRejectedValueOnce({ statusCode: 403 });
  await act(async () => {
    bindSyncAccount('bob', true);
  });
  await waitFor(() => expect(result.current.isUnavailable).toBe(true));
  expect(result.current.passport).toBeNull();
});

it('drops historical classic slides when the authenticated account changes', async () => {
  jest.mocked(tripsApi.getTripStory).mockResolvedValueOnce({
    success: true,
    data: { story: { title: 'Alice fictional classic story' } },
  } as any);
  const { result, rerender } = renderHook(() => useTripStory('trip-qa'), {
    wrapper,
  });
  await waitFor(() =>
    expect(result.current.data?.title).toBe('Alice fictional classic story'),
  );
  await act(async () => {
    mockUser = { _id: 'bob' };
    rerender({});
  });
  // The owner/session mismatch disables any new request. The direct route
  // unmounts the classic component, but the hook must not expose its old data either.
  expect(result.current.data).toBeUndefined();
});

it('requires positive API success and exact active membership, even if historical ownership matches', async () => {
  jest.mocked(tripsApi.getTrip).mockResolvedValueOnce({
    success: false,
    data: { trip: syntheticTrip },
  } as any);
  const { result } = renderHook(() => usePrivateTripPassport('trip-qa'), {
    wrapper,
  });
  await waitFor(() => expect(result.current.isUnavailable).toBe(true));
  expect(result.current.passport).toBeNull();
  jest.mocked(tripsApi.getTrip).mockResolvedValueOnce({
    success: true,
    data: { trip: { ...syntheticTrip, members: [] } },
  } as any);
  await act(async () => {
    await result.current.refetch();
  });
  expect(result.current.passport).toBeNull();
  expect(result.current.isUnavailable).toBe(true);
});

it('drops an in-flight result when the region revision changes, even on the same account and return to same region', async () => {
  let release: (value: any) => void = () => {};
  jest.mocked(tripsApi.getTrip).mockImplementationOnce(
    () =>
      new Promise(resolve => {
        release = resolve;
      }),
  );
  jest.mocked(tripsApi.getTrip).mockRejectedValue({ statusCode: 403 });
  const { result } = renderHook(() => usePrivateTripPassport('trip-qa'), {
    wrapper,
  });
  await waitFor(() => expect(tripsApi.getTrip).toHaveBeenCalledTimes(1));
  await act(async () => {
    useRegionStore.setState({ regionCode: 'US', regionRevision: 1 });
    useRegionStore.setState({ regionCode: 'IN', regionRevision: 2 });
    release({ success: true, data: { trip: syntheticTrip } });
  });
  await waitFor(() => expect(result.current.isUnavailable).toBe(true));
  expect(result.current.passport).toBeNull();
});
