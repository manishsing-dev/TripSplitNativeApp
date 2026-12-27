import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import {
  useCreateVendorPayoutBatch,
  useUpdateVendorPayouts,
  useVendorPayouts,
} from '../hooks/useLocal';
const mockGet = jest.fn();
const mockBatch = jest.fn();
const mockUpdate = jest.fn();
let mockRegion = 'IN';
jest.mock('../services/api/local', () => ({
  localDiscoverApi: {},
  localAdminApi: {},
  localMasterApi: {},
  localServicesApi: {},
  localVendorApi: {
    getPayoutSettings: (...args: any[]) => mockGet(...args),
    createPayoutBatch: (...args: any[]) => mockBatch(...args),
    updatePayoutSettings: (...args: any[]) => mockUpdate(...args),
  },
}));
jest.mock('../services/local/offlineVoucherVault', () => ({
  offlineVoucherVault: {},
}));
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: jest.fn(),
    getObject: jest.fn(),
    setObject: jest.fn(),
    deleteItem: jest.fn(),
    setItem: jest.fn(),
  },
}));
jest.mock('../stores/auth.store', () => ({ useAuthStore: jest.fn() }));
jest.mock('../stores/region.store', () => ({
  useRegionStore: Object.assign(
    (selector: any) => selector({ regionCode: mockRegion }),
    { getState: () => ({ regionCode: mockRegion }) },
  ),
}));
let client: ReturnType<typeof createTestQueryClient>;
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
const fixture = (vendorAccountId: string, regionCode = 'IN') => ({
  success: true,
  data: {
    vendorAccountId,
    regionCode,
    payoutAccount: null,
    summary: {
      currency: null,
      walletBalanceMinor: null,
      pendingEscrowMinor: null,
      balanceEvidence: 'recorded_ledger_only',
      providerVerificationStatus: 'review_required',
      financialOperationsStatus: 'review_required',
      reservationValueBasis: 'recorded_reservation_prices_not_verified_payment',
      reservationValuesByCurrency: { completed: [], upcoming: [], month: [] },
    },
    recentSettlements: [],
  },
});
beforeEach(() => {
  bindSyncAccount('owner-A', true);
  mockRegion = 'IN';
  mockGet.mockReset();
  mockBatch.mockReset();
  mockUpdate.mockReset();
  client = createTestQueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});
it('late owner-A and wrong-region payout read cannot replace current owner-B verified scope', async () => {
  let release: (v: unknown) => void = () => {};
  mockGet
    .mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        }),
    )
    .mockResolvedValueOnce(fixture('vendor-B'));
  const { result } = renderHook(() => useVendorPayouts(), { wrapper });
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(1));
  act(() => bindSyncAccount('owner-B', true));
  await waitFor(() =>
    expect(result.current.data?.vendorAccountId).toBe('vendor-B'),
  );
  await act(async () => {
    release(fixture('vendor-A'));
  });
  expect(result.current.data?.vendorAccountId).toBe('vendor-B');
  mockGet.mockResolvedValueOnce(fixture('vendor-B', 'US'));
  await act(async () => {
    const refetched = await result.current.refetch();
    expect(refetched.isError).toBe(true);
  });
  await waitFor(() => expect(result.current.data).toBeUndefined());
});
it('read-only payout batch and settings mutation fail locally without invoking API', async () => {
  const { result } = renderHook(
    () => ({
      batch: useCreateVendorPayoutBatch(),
      settings: useUpdateVendorPayouts(),
    }),
    { wrapper },
  );
  await act(async () => {
    await expect(result.current.batch.mutateAsync('1000')).rejects.toThrow(
      'unavailable',
    );
    await expect(
      result.current.settings.mutateAsync({
        accountHolderName: 'Synthetic',
        payoutCurrency: 'JPY',
        stripeConnectedAccountId: 'test-only',
      }),
    ).rejects.toThrow('read-only');
  });
  expect(mockBatch).not.toHaveBeenCalled();
  expect(mockUpdate).not.toHaveBeenCalled();
});
