import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import {
  renderHook,
  render,
  waitFor,
  act,
} from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { resolveSettlementTrip } from '../services/settlementTripIdentity';
import { useSettlement, useCalculateSettlement } from '../hooks/useSettlements';
import { LocalSettlementPreview } from '../components/trips/LocalSettlementPreview';

const mockDb = {
  getCanonicalTripId: jest.fn(
    async (_id: string): Promise<string | null> => null,
  ),
  getTripById: jest.fn(async (_id: string): Promise<any> => null),
  getPendingSyncQueue: jest.fn(async (_all: boolean): Promise<any[]> => []),
  getTripMembers: jest.fn(async (_id: string): Promise<any[]> => []),
  saveSettlement: jest.fn(async (_row: any) => {}),
};
const mockGetSettlement = jest.fn();
const mockCalculate = jest.fn();
jest.mock('../db', () => ({ getLocalDatabase: () => mockDb }));
jest.mock('../services/api', () => ({
  settlementsApi: {
    getSettlement: (...args: any[]) => mockGetSettlement(...args),
    calculateSettlement: (...args: any[]) => mockCalculate(...args),
  },
}));
jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    colors: { textPrimary: '#111', textSecondary: '#555', accent: '#369' },
  }),
}));
jest.mock('../utils/toast', () => ({ showToast: {} }));
jest.mock('../utils/notificationClaims', () => ({
  closeKnownNotificationClaim: jest.fn(),
}));

const uuid = '12345678-1234-4abc-9def-123456789abc';
const canonical = '23456789-1234-4abc-9def-123456789abc';
const server24 = 'abcdefabcdefabcdefabcdef';
const Wrapper = ({ children }: { children: React.ReactNode }) => {
  const [client] = React.useState(() =>
    createTestQueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    }),
  );
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
};
const response = (id: string) => ({
  success: true,
  data: {
    settlement: {
      tripId: id,
      baseCurrency: 'INR',
      isStale: false,
      transactions: [],
    },
    summary: {},
  },
});
beforeEach(() => {
  jest.clearAllMocks();
  mockDb.getCanonicalTripId.mockResolvedValue(null);
  mockDb.getTripById.mockResolvedValue(null);
  mockDb.getPendingSyncQueue.mockResolvedValue([]);
  mockDb.getTripMembers.mockResolvedValue([]);
  mockGetSettlement.mockReset();
  mockCalculate.mockReset();
  bindSyncAccount('alice', true);
});
afterEach(() => bindSyncAccount(null));

it('keeps current 24hex server route and trusts only verified UUID mapping or synced matching snapshot', async () => {
  expect(await resolveSettlementTrip(server24)).toEqual({
    kind: 'remote',
    tripId: server24,
  });
  expect(mockDb.getTripById).not.toHaveBeenCalled();
  mockDb.getCanonicalTripId.mockResolvedValueOnce(canonical);
  expect(await resolveSettlementTrip(uuid)).toEqual({
    kind: 'remote',
    tripId: canonical,
  });
  mockDb.getTripById.mockResolvedValueOnce({
    id: uuid,
    syncStatus: 'SYNCED',
    rawJson: JSON.stringify({ _id: uuid }),
  });
  expect(await resolveSettlementTrip(uuid)).toEqual({
    kind: 'remote',
    tripId: uuid,
  });
  mockDb.getTripById.mockResolvedValueOnce({
    id: uuid,
    syncStatus: 'SYNCED',
    rawJson: JSON.stringify({ _id: canonical }),
  });
  await expect(resolveSettlementTrip(uuid)).rejects.toThrow('Sync this trip');
  await expect(resolveSettlementTrip(uuid)).rejects.toThrow('Sync this trip');
  await expect(resolveSettlementTrip('')).rejects.toThrow('Sync this trip');
});
it('remote UUID get/calculate uses canonical remap instead of the local alias', async () => {
  mockDb.getCanonicalTripId.mockResolvedValue(canonical);
  mockGetSettlement.mockResolvedValue(response(canonical));
  mockCalculate.mockResolvedValue(response(canonical));
  const read = renderHook(() => useSettlement(uuid), { wrapper: Wrapper });
  await waitFor(() =>
    expect(read.result.current.data?.canonicalTripId).toBe(canonical),
  );
  expect(mockGetSettlement).toHaveBeenCalledWith(canonical);
  const calc = renderHook(() => useCalculateSettlement(), { wrapper: Wrapper });
  await act(async () => {
    await calc.result.current.mutateAsync(uuid);
  });
  expect(mockCalculate).toHaveBeenCalledWith(canonical);
});
it.each([
  ['JPY', 1500, 1500],
  ['KWD', 1234, 1.234],
  ['INR', 1234, 12.34],
])(
  'queued draft %s shows only local currency-specific estimate with no remote settlement request',
  async (currency, minor, amount) => {
    mockDb.getTripById.mockResolvedValue({
      id: uuid,
      syncStatus: 'PENDING',
      baseCurrency: currency,
      rawJson: JSON.stringify({ _id: uuid }),
    });
    mockDb.getPendingSyncQueue.mockResolvedValue([
      { entityType: 'trip', entityId: uuid, operationType: 'CREATE' },
    ]);
    mockDb.getTripMembers.mockResolvedValue([
      {
        userId: 'alice',
        displayName: 'Alice',
        totalPaidMinor: minor,
        totalOwesMinor: 0,
      },
      {
        userId: 'bob',
        displayName: 'Bob',
        totalPaidMinor: 0,
        totalOwesMinor: minor,
      },
    ]);
    const read = renderHook(() => useSettlement(uuid), { wrapper: Wrapper });
    await waitFor(() =>
      expect(read.result.current.isSuccess || read.result.current.isError).toBe(
        true,
      ),
    );
    expect(read.result.current.error).toBeNull();
    expect(read.result.current.data?.settlement.localPreview).toBe(true);
    const result = read.result.current.data!.settlement;
    expect(result.baseCurrency).toBe(currency);
    expect(result.transactions[0].amount).toBe(amount);
    expect(result.transactions[0]._id).toBeUndefined();
    expect(mockGetSettlement).not.toHaveBeenCalled();
    const calc = renderHook(() => useCalculateSettlement(), {
      wrapper: Wrapper,
    });
    await act(async () => {
      expect(await calc.result.current.mutateAsync(uuid)).toMatchObject({
        baseCurrency: currency,
        localPreview: true,
        totalAmount: amount,
      });
    });
    expect(mockCalculate).not.toHaveBeenCalled();
    expect(mockDb.saveSettlement).not.toHaveBeenCalled();
    const preview = render(
      <LocalSettlementPreview
        transactions={result.transactions}
        currency={currency}
        refreshing={false}
        onRefresh={jest.fn()}
      />,
    );
    expect(
      preview.getByText(
        'Sync this trip to verify balances and enable payment actions.',
      ),
    ).toBeTruthy();
    expect(preview.queryByText('Pay')).toBeNull();
  },
);
it('unverified UUID and delayed old-account resolution never dispatch, or write a local estimate', async () => {
  const read = renderHook(() => useSettlement(uuid), { wrapper: Wrapper });
  await waitFor(() => expect(read.result.current.isError).toBe(true));
  expect(mockGetSettlement).not.toHaveBeenCalled();
  const calc = renderHook(() => useCalculateSettlement(), { wrapper: Wrapper });
  await act(async () => {
    await expect(calc.result.current.mutateAsync(uuid)).rejects.toThrow(
      'Sync this trip',
    );
  });
  expect(mockCalculate).not.toHaveBeenCalled();
  let complete!: (value: string) => void;
  mockDb.getCanonicalTripId.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        complete = resolve;
      }),
  );
  const old = resolveSettlementTrip(uuid);
  bindSyncAccount('bob', true);
  complete(canonical);
  await expect(old).rejects.toThrow('Offline account changed');
  expect(mockDb.saveSettlement).not.toHaveBeenCalled();
});
it('unknown currency or unbalanced local members do not fabricate a zero/INR preview', async () => {
  mockDb.getTripById.mockResolvedValue({
    id: uuid,
    syncStatus: 'PENDING',
    baseCurrency: 'ZZZ',
  });
  mockDb.getPendingSyncQueue.mockResolvedValue([
    { entityType: 'trip', entityId: uuid, operationType: 'CREATE' },
  ]);
  await expect(resolveSettlementTrip(uuid)).rejects.toThrow('Sync this trip');
  mockDb.getTripById.mockResolvedValue({
    id: uuid,
    syncStatus: 'PENDING',
    baseCurrency: 'JPY',
  });
  mockDb.getTripMembers.mockResolvedValue([
    { userId: 'alice', totalPaidMinor: 100, totalOwesMinor: 0 },
  ]);
  const read = renderHook(() => useSettlement(uuid), { wrapper: Wrapper });
  await waitFor(() => expect(read.result.current.isError).toBe(true));
  expect(read.result.current.data).toBeUndefined();
  expect(mockDb.saveSettlement).not.toHaveBeenCalled();
  expect(mockGetSettlement).not.toHaveBeenCalled();
});
