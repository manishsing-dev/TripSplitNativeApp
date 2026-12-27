import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import {
  useVendorSession,
  useVendorBusinessesDirectory,
  useVendorDashboardSummary,
} from '../hooks/useLocal';
import {
  safeVendorSession,
  verifiedVendorBusinessPage,
  combineVendorBusinessPages,
} from '../utils/vendorHomeScope';

const mockSession = jest.fn(),
  mockBusinesses = jest.fn(),
  mockDashboard = jest.fn();
let mockRegion = 'IN';
jest.mock('../services/api/local', () => ({
  localDiscoverApi: {},
  localAdminApi: {},
  localMasterApi: {},
  localServicesApi: {},
  localVendorApi: {
    getSession: (...a: any[]) => mockSession(...a),
    getBusinessesSummary: (...a: any[]) => mockBusinesses(...a),
    getDashboardSummary: (...a: any[]) => mockDashboard(...a),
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
const session = (owner: string, vendor: string, region = 'IN') => ({
  success: true,
  data: {
    hasVendorAccount: true,
    token: 'synthetic-private-bearer',
    vendor: {
      id: vendor,
      mongoUserId: owner,
      regionCode: region,
      status: 'active',
      email: 'fixture@example.test',
      phoneOtpHash: 'synthetic-secret',
      name: 'Partner',
    },
  },
});
const page = (
  vendor: string,
  region: string,
  p: number,
  total: number,
  offset = (p - 1) * 20,
) => ({
  success: true,
  data: Array.from(
    { length: Math.max(0, Math.min(20, total - (p - 1) * 20)) },
    (_, i) => ({
      id: vendor + '-' + (offset + i),
      vendorId: vendor,
      regionCode: region,
      businessName: 'Fixture ' + i,
      category: 'hotel',
      status: 'draft',
      verificationStatus: 'pending',
    }),
  ),
  pagination: {
    page: p,
    limit: 20,
    total,
    totalPages: Math.max(1, Math.ceil(total / 20)),
    hasMore: p * 20 < total,
  },
});
beforeEach(() => {
  bindSyncAccount('owner-A', true);
  mockRegion = 'IN';
  mockSession.mockReset();
  mockBusinesses.mockReset();
  mockDashboard.mockReset();
  client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null, true);
});
it('session never caches bearer or old account result, and wrong region cannot become activation', async () => {
  let release: (v: unknown) => void = () => {};
  mockSession
    .mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        }),
    )
    .mockResolvedValueOnce(session('owner-B', 'vendor-B'));
  const { result } = renderHook(() => useVendorSession(), { wrapper });
  await waitFor(() => expect(mockSession).toHaveBeenCalledTimes(1));
  act(() => bindSyncAccount('owner-B', true));
  await waitFor(() => expect(result.current.data?.vendor?.id).toBe('vendor-B'));
  await act(async () => release(session('owner-A', 'vendor-A')));
  expect(result.current.data?.vendor?.id).toBe('vendor-B');
  expect(
    JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map(q => q.state.data),
    ),
  ).not.toMatch(/synthetic-private-bearer|synthetic-secret|vendor-A/);
  mockSession.mockResolvedValueOnce(session('owner-B', 'vendor-B', 'US'));
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(() =>
    safeVendorSession(
      {
        success: true,
        data: { hasVendorAccount: false, vendor: { id: 'bad' } },
      },
      { owner: 'owner-B', epoch: 1, region: 'IN' },
    ),
  ).toThrow();
});
it('directory pages are scoped, 21 exact rows, no old rows after account switch or duplicate page', async () => {
  mockBusinesses
    .mockResolvedValueOnce(page('vendor-A', 'IN', 1, 21))
    .mockResolvedValueOnce(page('vendor-A', 'IN', 2, 21));
  const { result, rerender } = renderHook<
    ReturnType<typeof useVendorBusinessesDirectory>,
    { vendorId: string }
  >(({ vendorId }) => useVendorBusinessesDirectory({ vendorId, limit: 20 }), {
    wrapper,
    initialProps: { vendorId: 'vendor-A' },
  });
  await waitFor(() => expect(result.current.data?.items).toHaveLength(20));
  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.data?.items).toHaveLength(21));
  expect(result.current.hasNextPage).toBe(false);
  let release: (v: unknown) => void = () => {};
  mockBusinesses.mockImplementationOnce(
    () =>
      new Promise(r => {
        release = r;
      }),
  );
  await act(async () => {
    void result.current.refetch();
  });
  await waitFor(() => expect(mockBusinesses).toHaveBeenCalledTimes(3));
  mockBusinesses
    .mockResolvedValueOnce(page('vendor-B', 'US', 1, 21))
    .mockResolvedValueOnce(page('vendor-B', 'US', 2, 21, 0));
  act(() => {
    mockRegion = 'US';
    bindSyncAccount('owner-B', true);
    rerender({ vendorId: 'vendor-B' });
  });
  expect(
    result.current.data?.items.some(x => x.vendorId === 'vendor-A'),
  ).not.toBe(true);
  await waitFor(() =>
    expect(result.current.data?.items[0]?.vendorId).toBe('vendor-B'),
  );
  await act(async () => release(page('vendor-A', 'IN', 1, 21)));
  expect(result.current.data?.items[0]?.vendorId).toBe('vendor-B');
  await act(async () => {
    await result.current.fetchNextPage();
  });
  await waitFor(() => expect(result.current.data).toBeUndefined());
  expect(result.current.error).toBeTruthy();
});
it('malformed page and dashboard errors never synthesize empty data', async () => {
  const scope = { owner: 'owner-A', epoch: 1, region: 'IN' };
  expect(() =>
    verifiedVendorBusinessPage(
      { ...page('vendor-A', 'IN', 1, 21), pagination: undefined },
      scope,
      1,
      20,
      'vendor-A',
    ),
  ).toThrow();
  expect(() =>
    verifiedVendorBusinessPage(
      page('vendor-A', 'US', 1, 21),
      scope,
      1,
      20,
      'vendor-A',
    ),
  ).toThrow();
  expect(
    combineVendorBusinessPages([
      verifiedVendorBusinessPage(page('vendor-A', 'IN', 1, 21), scope, 1, 20),
      verifiedVendorBusinessPage(
        page('vendor-A', 'IN', 2, 21, 0),
        scope,
        2,
        20,
      ),
    ]),
  ).toBeNull();
  mockDashboard.mockResolvedValueOnce({ success: true, data: {} });
  const { result } = renderHook(() => useVendorDashboardSummary(), { wrapper });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
});
