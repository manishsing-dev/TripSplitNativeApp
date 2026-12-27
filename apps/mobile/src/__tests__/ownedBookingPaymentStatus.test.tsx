import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import { reviewOwnedPaymentStatus } from '../utils/ownedBookingPaymentStatus';
import { useTravelerBookingPaymentStatus } from '../hooks/useLocal';
const mockGet = jest.fn();
const mockPost = jest.fn();
const mockDeny = jest.fn();
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: jest.fn(),
    setItem: jest.fn(),
    getObject: jest.fn(),
    setObject: jest.fn(),
    deleteItem: jest.fn(),
  },
}));
jest.mock('../services/api/client', () => ({
  __esModule: true,
  default: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
  },
}));
jest.mock('../services/api/local', () => ({
  localDiscoverApi: jest.requireActual('../services/api/local/discover.api')
    .localDiscoverApi,
  localVendorApi: {},
  localMasterApi: {},
  localServicesApi: {},
  localAdminApi: {},
}));
jest.mock('../services/local/offlineVoucherVault', () => ({
  offlineVoucherVault: {
    subscribe: () => () => {},
    getRevision: () => 0,
    denyBooking: (...args: any[]) => mockDeny(...args),
  },
}));
jest.mock('../stores/auth.store', () => ({ useAuthStore: jest.fn() }));
jest.mock('../stores/region.store', () => ({ useRegionStore: jest.fn() }));
const id = 'booking-fixture';
const booking = {
  id,
  businessId: 'business-fixture',
  serviceId: 'service-fixture',
  paymentMode: 'ONLINE_ESCROW',
  priceSnapshotMinor: 12345,
  currency: 'KWD',
};
const pending = {
  bookingRequestId: id,
  bookingStatus: 'accepted',
  paymentMode: 'ONLINE_ESCROW',
  recordedPaymentStatus: 'CREATED',
  provider: 'razorpay',
  providerMode: null,
  quote: { amountMinor: 12345, currency: 'KWD', currencyExponent: 3 },
  reservation: null,
  captureStatus: 'pending',
  captureVerified: false,
  fundsCaptured: null,
  launchAllowed: false,
};
let client: ReturnType<typeof createTestQueryClient>;
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  bindSyncAccount('owner-A', true);
  mockGet.mockReset();
  mockPost.mockReset();
  mockDeny.mockClear();
  client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('exact owned pending and historical held/refund status do not prove capture or launch', () => {
  expect(reviewOwnedPaymentStatus(pending, booking, id)).toMatchObject({
    quote: { currency: 'KWD', minor: 12345, major: 12.345, exponent: 3 },
    captureStatus: 'pending',
    captureVerified: false,
    launchAllowed: false,
    fundsCaptured: null,
  });
  for (const recordedPaymentStatus of [
    'ESCROW_HELD',
    'REFUNDED',
    'AUTHORIZED',
    'PARTIALLY_REFUNDED',
  ]) {
    expect(
      reviewOwnedPaymentStatus(
        { ...pending, recordedPaymentStatus, captureStatus: 'review_required' },
        booking,
        id,
      ),
    ).toMatchObject({
      captureStatus: 'review_required',
      captureVerified: false,
      launchAllowed: false,
      fundsCaptured: null,
    });
  }
});
it('mismatched identity/currency/exponent/amount or unexpected capture/launch is unavailable', () => {
  for (const bad of [
    { ...pending, bookingRequestId: 'other' },
    { ...pending, quote: { ...pending.quote, amountMinor: 12346 } },
    { ...pending, quote: { ...pending.quote, currency: 'INR' } },
    { ...pending, quote: { ...pending.quote, currencyExponent: 2 } },
    { ...pending, launchAllowed: true },
    { ...pending, captureVerified: true },
    { ...pending, fundsCaptured: true },
    { ...pending, recordedPaymentStatus: 'ESCROW_HELD' },
    { ...pending, provider: 'mock' },
    { ...pending, bookingStatus: 'UNKNOWN' },
  ])
    expect(reviewOwnedPaymentStatus(bad, booking, id)).toBeNull();
  expect(
    reviewOwnedPaymentStatus(
      pending,
      { ...booking, _isOfflineCached: true },
      id,
    ),
  ).toBeNull();
});
it('actual pay-at-host reservation is no funds; known zero quote can be displayed without provider proof', () => {
  const b = { ...booking, paymentMode: 'PAY_AT_HOST' };
  const h = {
    ...pending,
    paymentMode: 'PAY_AT_HOST',
    recordedPaymentStatus: 'PAY_AT_HOST_CONFIRMED',
    provider: 'pay_at_host',
    providerMode: 'not_applicable',
    reservation: {
      id: 'res-fixture',
      bookingRequestId: id,
      businessId: booking.businessId,
      serviceId: booking.serviceId,
      status: 'confirmed',
      paymentMode: 'PAY_AT_HOST',
      priceSnapshotMinor: 12345,
      currency: 'KWD',
    },
    captureStatus: 'pay_at_host_confirmed',
    fundsCaptured: false,
  };
  expect(reviewOwnedPaymentStatus(h, b, id)).toMatchObject({
    captureStatus: 'pay_at_host_confirmed',
    fundsCaptured: false,
    captureVerified: false,
    launchAllowed: false,
  });
  expect(
    reviewOwnedPaymentStatus(
      { ...h, reservation: { ...h.reservation, bookingRequestId: 'other' } },
      b,
      id,
    ),
  ).toBeNull();
  const zero = {
    ...pending,
    quote: { amountMinor: 0, currency: 'KWD', currencyExponent: 3 },
    recordedPaymentStatus: null,
    provider: null,
    captureStatus: 'not_started',
  };
  expect(
    reviewOwnedPaymentStatus(zero, { ...booking, priceSnapshotMinor: 0 }, id)
      ?.quote.major,
  ).toBe(0);
});
it('read-only GET only, no provider order; mismatch/error masks old status and stale owner cannot fetch under new account', async () => {
  mockGet.mockResolvedValueOnce({ success: true, data: pending });
  const { result } = renderHook(
    () => useTravelerBookingPaymentStatus(id, booking, true),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.data?.captureStatus).toBe('pending'),
  );
  expect(mockGet).toHaveBeenCalledWith(
    '/discover/traveler/bookings/booking-fixture/payment-status',
  );
  expect(mockPost).not.toHaveBeenCalled();
  mockGet.mockResolvedValueOnce({
    success: true,
    data: { ...pending, quote: { ...pending.quote, amountMinor: 1 } },
  });
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(result.current.data).toBeUndefined();
  let resolve!: (data: unknown) => void;
  mockGet.mockImplementationOnce(
    () =>
      new Promise(r => {
        resolve = r;
      }),
  );
  let request!: Promise<unknown>;
  act(() => {
    request = result.current.refetch();
  });
  await waitFor(() => expect(mockGet).toHaveBeenCalledTimes(3));
  act(() => bindSyncAccount('owner-B', true));
  await act(async () => {
    resolve({ success: true, data: pending });
    await request;
  });
  expect(result.current.data).toBeUndefined();
  expect(mockGet).toHaveBeenCalledTimes(3);
  expect(mockPost).not.toHaveBeenCalled();
});

it('explicit owned status denial hides any previous status and marks existing booking authorization denied', async () => {
  mockGet.mockResolvedValueOnce({ success: true, data: pending });
  const { result } = renderHook(
    () => useTravelerBookingPaymentStatus(id, booking, true),
    { wrapper },
  );
  await waitFor(() =>
    expect(result.current.data?.captureStatus).toBe('pending'),
  );
  mockGet.mockRejectedValueOnce(
    Object.assign(new Error('denied'), { statusCode: 403 }),
  );
  await act(async () => {
    await result.current.refetch();
  });
  await waitFor(() => expect(result.current.accessDenied).toBe(true));
  expect(result.current.data).toBeUndefined();
  expect(mockDeny).toHaveBeenCalledWith(id, expect.any(Number));
  expect(mockPost).not.toHaveBeenCalled();
});
