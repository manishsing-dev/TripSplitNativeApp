import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { notifyTripRevocation } from '../db/tripRevocation';

jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN', regionRevision: 0 };
  return {
    useRegionStore: Object.assign((selector: any) => selector(state), {
      getState: () => state,
    }),
  };
});
const mockGetLocalTrips = jest.fn();
const mockGetDashboardExpenses = jest.fn();
const mockGetSyncMetadata = jest.fn();

const offlineError = Object.assign(new Error('Network Error'), {
  code: 'ERR_NETWORK',
  isAxiosError: true,
});

const mockDashboardApi = {
  getDashboard: jest.fn(async () => {
    throw offlineError;
  }),
  getSummary: jest.fn(async () => {
    throw offlineError;
  }),
  getBalances: jest.fn(async () => {
    throw offlineError;
  }),
  getTrips: jest.fn(async () => {
    throw offlineError;
  }),
  getAnalytics: jest.fn(async () => {
    throw offlineError;
  }),
  getActions: jest.fn(async () => {
    throw offlineError;
  }),
};

const mockUser = {
  _id: 'user-a',
  firebaseUid: 'fb-a',
};

jest.mock('../services/api/dashboard.api', () => ({
  dashboardApi: mockDashboardApi,
}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getLocalTrips: (...args: any[]) => mockGetLocalTrips(...args),
  },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    getDashboardExpenses: (...args: any[]) => mockGetDashboardExpenses(...args),
  },
}));
jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    getSyncMetadata: (...args: any[]) => mockGetSyncMetadata(...args),
  }),
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector: (s: any) => any) =>
      selector({ isAuthenticated: true, isInitialized: true, user: mockUser }),
    { getState: () => ({ user: mockUser }) },
  ),
}));

import {
  clearOfflineDashboardSnapshotCache,
  useDashboardActions,
  useDashboardAnalytics,
  useDashboardBalances,
  useDashboardTrips,
} from '../hooks/useDashboard';

function makeWrapper() {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const wrapper = ({ children }: React.PropsWithChildren) =>
    React.createElement(QueryClientProvider, { client }, children);
  return { client, wrapper };
}

describe('IMP-10: shared offline dashboard snapshot deduplication', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearOfflineDashboardSnapshotCache();
    bindSyncAccount('user-a', true);
    mockUser._id = 'user-a';
    mockUser.firebaseUid = 'fb-a';
    mockGetLocalTrips.mockResolvedValue([
      {
        id: 'trip-1',
        title: 'Goa',
        status: 'active',
        startDate: '2026-12-25T00:00:00Z',
        endDate: '2026-12-28T00:00:00Z',
        baseCurrency: 'INR',
        totalSpent: 500,
        totalBudget: 1000,
      },
    ]);
    mockGetDashboardExpenses.mockResolvedValue([
      {
        id: 'exp-1',
        tripId: 'trip-1',
        title: 'Dinner',
        category: 'food',
        amountBase: 500,
        baseCurrency: 'INR',
        date: '2026-12-20T09:00:00Z',
        paidBy: 'user-a',
        isArchived: false,
        isSettled: false,
        splits: [{ userId: 'user-a', isPaid: true }],
      },
    ]);
    mockGetSyncMetadata.mockResolvedValue('2026-12-20T10:00:00Z');
  });

  it('computes one offline snapshot during a simultaneous four-section outage and keeps panels consistent', async () => {
    const { client, wrapper } = makeWrapper();
    const filters = { currency: 'INR' };

    const { result } = renderHook(
      () => ({
        balances: useDashboardBalances(filters),
        trips: useDashboardTrips(filters),
        analytics: useDashboardAnalytics(filters),
        actions: useDashboardActions(filters),
      }),
      { wrapper },
    );

    await waitFor(() => {
      expect(result.current.balances.isSuccess).toBe(true);
      expect(result.current.trips.isSuccess).toBe(true);
      expect(result.current.analytics.isSuccess).toBe(true);
      expect(result.current.actions.isSuccess).toBe(true);
    });

    expect(mockGetLocalTrips).toHaveBeenCalledTimes(1);
    expect(mockGetDashboardExpenses).toHaveBeenCalledTimes(1);
    expect(mockGetSyncMetadata).toHaveBeenCalledTimes(1);
    expect(result.current.balances.data).toEqual({ balances: null });
    expect(result.current.trips.data?.quickStats.totalExpenses).toBe(1);
    expect(result.current.analytics.data?.recentExpenses).toHaveLength(1);
    expect(result.current.analytics.data?.categories).toEqual([
      { category: 'food', currency: 'INR', totalAmount: 500, percentage: 100 },
    ]);
    expect(result.current.actions.data).toEqual({ pendingActions: [] });

    client.clear();
  });

  it('isolates cached snapshots across filter changes and clears immediately on account switch', async () => {
    const { client, wrapper } = makeWrapper();

    const first = renderHook(() => useDashboardTrips({ currency: 'INR' }), {
      wrapper,
    });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(1);

    const diffFilter = renderHook(
      () => useDashboardTrips({ currency: 'USD' }),
      {
        wrapper,
      },
    );
    await waitFor(() => expect(diffFilter.result.current.isSuccess).toBe(true));
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(2);

    first.unmount();
    diffFilter.unmount();
    bindSyncAccount('user-b', true);
    mockUser._id = 'user-b';
    mockUser.firebaseUid = 'fb-b';
    const nextAccount = renderHook(
      () => useDashboardAnalytics({ currency: 'INR' }),
      { wrapper },
    );
    await waitFor(() =>
      expect(nextAccount.result.current.isSuccess).toBe(true),
    );
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(3);

    client.clear();
  });

  it('does not cache rejected offline snapshot builds', async () => {
    mockGetLocalTrips.mockRejectedValueOnce(new Error('SQLite busy'));
    const { client, wrapper } = makeWrapper();

    const failed = renderHook(() => useDashboardBalances(), { wrapper });
    await waitFor(() => expect(failed.result.current.isError).toBe(true));

    const retried = renderHook(() => useDashboardTrips(), { wrapper });
    await waitFor(() => expect(retried.result.current.isSuccess).toBe(true));
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(2);

    client.clear();
  });
  it('evicts the same-account offline snapshot immediately when trip access is revoked', async () => {
    const { client, wrapper } = makeWrapper();
    const first = renderHook(() => useDashboardTrips(), { wrapper });
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true));
    expect(first.result.current.data?.activeTrips).toHaveLength(1);
    first.unmount();
    client.clear();
    mockGetLocalTrips.mockResolvedValue([]);
    notifyTripRevocation();
    const second = renderHook(() => useDashboardTrips(), { wrapper });
    await waitFor(() => expect(second.result.current.isError).toBe(true));
    expect(second.result.current.data).toBeUndefined();
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(2);
  });

  it('rejects an in-flight pre-revocation snapshot instead of re-caching its old trip', async () => {
    let resolveExpenses!: (value: any[]) => void;
    mockGetDashboardExpenses.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          resolveExpenses = resolve;
        }),
    );
    const { client, wrapper } = makeWrapper();
    const pending = renderHook(() => useDashboardTrips(), { wrapper });
    await waitFor(() => expect(resolveExpenses).toBeDefined());
    notifyTripRevocation();
    resolveExpenses([]);
    await waitFor(() => expect(pending.result.current.isError).toBe(true));
    expect(pending.result.current.data).toBeUndefined();
    pending.unmount();
    client.clear();
    mockGetLocalTrips.mockResolvedValue([]);
    const retry = renderHook(() => useDashboardTrips(), { wrapper });
    await waitFor(() => expect(retry.result.current.isError).toBe(true));
    expect(mockGetLocalTrips).toHaveBeenCalledTimes(2);
  });
});
