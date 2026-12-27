import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useMyTrips, useLatestTrip } from '../hooks/useTrips';
import { useTripExpenses, useInfiniteTripExpenses } from '../hooks/useExpenses';
import { useSettlement } from '../hooks/useSettlements';
import { expensesApi, tripsApi, settlementsApi } from '../services/api';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { settlementRepository } from '../repositories/settlement.repository';

jest.mock('../services/api', () => ({
  tripsApi: { getMyTrips: jest.fn() },
  expensesApi: { getTripExpenses: jest.fn() },
  settlementsApi: { getSettlement: jest.fn() },
}));
jest.mock('../utils/toast', () => ({}));
jest.mock('../sync/syncEngine', () => ({}));
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getCanonicalTripId: jest.fn(async () => null),
    reconcileServerTrips: jest.fn(async () => {}),
    getLocalTrips: jest.fn(async () => []),
  },
}));
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    hasFinancialConflict: jest.fn(async () => false),
    reconcileServerExpenses: jest.fn(async () => {}),
    getTripExpenses: jest.fn(async () => []),
  },
}));
jest.mock('../repositories/settlement.repository', () => ({
  settlementRepository: {
    reconcileServerSettlement: jest.fn(async () => {}),
  },
}));

const client = createTestQueryClient({
  defaultOptions: { queries: { retry: false } },
});
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  bindSyncAccount('alice', true);
  jest.clearAllMocks();
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

const late = (data: unknown) => async () => {
  await Promise.resolve();
  bindSyncAccount('bob');
  return data as any;
};
const lateFailure = async () => {
  await Promise.resolve();
  bindSyncAccount('bob');
  throw { code: 'NETWORK_OFFLINE' };
};

it.each([false, true])(
  'does not reconcile or fall back for an old account trip-list response (failed=%s)',
  async failed => {
    jest
      .mocked(tripsApi.getMyTrips)
      .mockImplementationOnce(
        failed
          ? lateFailure
          : late({ data: { trips: [{ _id: 'alice-trip' }] } }),
      );
    const { result } = renderHook(() => useMyTrips(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(tripRepository.reconcileServerTrips).not.toHaveBeenCalled();
    expect(tripRepository.getLocalTrips).not.toHaveBeenCalled();
  },
);

it('does not expose an old-account latest trip', async () => {
  jest
    .mocked(tripsApi.getMyTrips)
    .mockImplementationOnce(late({ data: { trips: [{ _id: 'alice-trip' }] } }));
  const { result } = renderHook(() => useLatestTrip(), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(tripRepository.getLocalTrips).not.toHaveBeenCalled();
});

it.each([false, true])(
  'does not expose or reconcile an old-account trip-expense page (infinite=%s)',
  async infinite => {
    jest
      .mocked(expensesApi.getTripExpenses)
      .mockImplementationOnce(
        late({ data: { expenses: [{ _id: 'alice-expense' }] } }),
      );
    const useExpenses = infinite ? useInfiniteTripExpenses : useTripExpenses;
    const { result } = renderHook(() => useExpenses('alice-trip'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(expenseRepository.reconcileServerExpenses).not.toHaveBeenCalled();
    expect(expenseRepository.getTripExpenses).not.toHaveBeenCalled();
  },
);

it('does not reconcile an old-account settlement response containing debt', async () => {
  jest.mocked(settlementsApi.getSettlement).mockImplementationOnce(
    late({
      success: true,
      data: { settlement: { transactions: [{ amount: 100 }] }, summary: {} },
    }),
  );
  const { result } = renderHook(
    () => useSettlement('123456789012345678901234'),
    { wrapper },
  );
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(settlementRepository.reconcileServerSettlement).not.toHaveBeenCalled();
});

it('preserves legitimate same-account offline trip fallback but rejects server denial', async () => {
  jest
    .mocked(tripsApi.getMyTrips)
    .mockRejectedValueOnce({ code: 'NETWORK_OFFLINE' });
  jest.mocked(tripRepository.getLocalTrips).mockResolvedValueOnce([
    {
      id: 'alice-trip',
      title: 'Alice offline trip',
      baseCurrency: 'INR',
      totalBudgetMinor: 0,
      totalSpentMinor: 0,
    },
  ] as any);
  const { result } = renderHook(() => useMyTrips(), { wrapper });
  await waitFor(() =>
    expect(result.current.data?.pages[0]?.trips[0]?.title).toBe(
      'Alice offline trip',
    ),
  );
  expect(tripRepository.getLocalTrips).toHaveBeenCalledTimes(1);
  jest.mocked(tripsApi.getMyTrips).mockRejectedValue({ statusCode: 403 });
  await act(async () => {
    const response = await result.current.refetch();
    expect(response.isError).toBe(true);
  });
  expect(tripRepository.getLocalTrips).toHaveBeenCalledTimes(1);
});
