import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { renderHook, act } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount } from '../db/sessionEpoch';
import {
  reviewBookingQuote,
  reviewExistingCheckoutIntent,
  verifiedPayAtHostReservation,
} from '../utils/bookingCheckoutReview';
import { useCheckoutBooking } from '../hooks/useLocal';
import { localDiscoverApi } from '../services/api/local/discover.api';

const mockPost = jest.fn();
const mockSaveVoucher = jest.fn();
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
  default: { post: (...args: any[]) => mockPost(...args) },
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
    saveVoucher: (...args: any[]) => mockSaveVoucher(...args),
  },
}));
jest.mock('../stores/auth.store', () => ({ useAuthStore: jest.fn() }));
jest.mock('../stores/region.store', () => ({ useRegionStore: jest.fn() }));
const bookingId = 'bk-fixture';
const owner = 'traveler-fixture';
const booking = (currency = 'INR', priceSnapshotMinor = 12345): any => ({
  id: bookingId,
  currency,
  priceSnapshotMinor,
  priceBreakdown: { currency, travelerPaysMinor: priceSnapshotMinor },
});
function intent(source: any = booking()): any {
  return {
    bookingPayment: {
      id: 'pay-fixture',
      bookingRequestId: bookingId,
      travelerUserId: owner,
      paymentMode: 'ONLINE_ESCROW',
      provider: 'razorpay',
      providerOrderId: 'order_fixture',
      status: 'CREATED',
      grossAmountMinor: source.priceSnapshotMinor,
      currency: source.currency,
    },
    paymentMode: 'ONLINE_ESCROW',
    provider: 'razorpay',
    orderId: 'order_fixture',
    amountMinor: source.priceSnapshotMinor,
    currency: source.currency,
    requiresGatewayCheckout: true,
  };
}
function host(source: any = booking()): any {
  return {
    bookingPayment: {
      id: 'pay-host',
      bookingRequestId: bookingId,
      travelerUserId: owner,
      paymentMode: 'PAY_AT_HOST',
      provider: 'pay_at_host',
      status: 'PAY_AT_HOST_CONFIRMED',
      reservationId: 'res-host',
      grossAmountMinor: source.priceSnapshotMinor,
      currency: source.currency,
    },
    paymentMode: 'PAY_AT_HOST',
    requiresGatewayCheckout: false,
    reservation: {
      id: 'res-host',
      bookingRequestId: bookingId,
      status: 'confirmed',
      paymentMode: 'PAY_AT_HOST',
      travelerUserId: owner,
      priceSnapshotMinor: source.priceSnapshotMinor,
      currency: source.currency,
    },
  };
}
let client: ReturnType<typeof createTestQueryClient>;
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  bindSyncAccount(owner, true);
  mockPost.mockReset();
  mockSaveVoucher.mockReset();
  client = createTestQueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it.each([
  ['INR', 12345, 123.45],
  ['JPY', 12345, 12345],
  ['KWD', 12345, 12.345],
])(
  'retains exact frozen %s gross and coherent owner/order proof without granting launch',
  (currency, minor, major) => {
    const source = booking(currency as string, minor as number);
    const quote = reviewBookingQuote(source, bookingId)!;
    expect(quote.major).toBe(major);
    const reviewed = reviewExistingCheckoutIntent(intent(source), quote, owner);
    expect(reviewed).toMatchObject({
      minor,
      currency,
      major,
      orderId: 'order_fixture',
    });
  },
);

it('missing/unknown currency, nominal amount, invalid quote, wrong owner/order/amount/provider are unavailable', () => {
  for (const source of [
    { ...booking(), currency: undefined },
    booking('XXX'),
    booking('INR', 0),
    booking('INR', -1),
    booking('INR', 1.5),
    { ...booking(), _isOfflineCached: true },
    {
      ...booking(),
      priceBreakdown: { currency: 'INR', travelerPaysMinor: 12346 },
    },
  ])
    expect(reviewBookingQuote(source, bookingId)).toBeNull();
  const quote = reviewBookingQuote(booking(), bookingId)!;
  const base = intent();
  for (const candidate of [
    { ...base, provider: undefined },
    { ...base, provider: 'mock' },
    { ...base, orderId: 'order_mock_fixture' },
    { ...base, amountMinor: 12346 },
    { ...base, currency: 'USD' },
    { ...base, requiresGatewayCheckout: false },
    {
      ...base,
      bookingPayment: { ...base.bookingPayment, travelerUserId: 'other' },
    },
    {
      ...base,
      bookingPayment: {
        ...base.bookingPayment,
        providerOrderId: 'order_other',
      },
    },
    {
      ...base,
      bookingPayment: { ...base.bookingPayment, bookingRequestId: 'other' },
    },
    {
      ...base,
      bookingPayment: { ...base.bookingPayment, grossAmountMinor: 12346 },
    },
  ])
    expect(reviewExistingCheckoutIntent(candidate, quote, owner)).toBeNull();
});

it('interim API and hook never create ONLINE_ESCROW orders; explicit verified PAY_AT_HOST can succeed', async () => {
  const { result } = renderHook(() => useCheckoutBooking(), { wrapper });
  await expect(
    localDiscoverApi.checkoutBooking(bookingId, {
      paymentMode: 'ONLINE_ESCROW',
    }),
  ).rejects.toMatchObject({ code: 'ONLINE_CHECKOUT_UNAVAILABLE' });
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        bookingRequestId: bookingId,
        paymentMode: 'ONLINE_ESCROW',
        reviewedBooking: booking(),
      }),
    ).rejects.toMatchObject({ code: 'ONLINE_CHECKOUT_UNAVAILABLE' });
  });
  expect(mockPost).not.toHaveBeenCalled();
  mockPost.mockResolvedValueOnce({ success: true, data: host() });
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        bookingRequestId: bookingId,
        paymentMode: 'PAY_AT_HOST',
        idempotencyKey: 'host-review-fixture',
        reviewedBooking: booking(),
      }),
    ).resolves.toMatchObject({ success: true });
  });
  expect(mockPost).toHaveBeenCalledTimes(1);
  expect(mockPost).toHaveBeenCalledWith(
    '/discover/bookings/bk-fixture/checkout',
    { paymentMode: 'PAY_AT_HOST', idempotencyKey: 'host-review-fixture' },
    { headers: { 'Idempotency-Key': 'host-review-fixture' } },
  );
  expect(mockSaveVoucher).toHaveBeenCalledTimes(1);
});

it('host acceptance alone, wrong owner or mismatched reservation cannot become a confirmed checkout', async () => {
  const quote = reviewBookingQuote(booking(), bookingId)!;
  const h = host();
  expect(verifiedPayAtHostReservation(h, quote, owner)).toBe(true);
  for (const bad of [
    { ...h, reservation: undefined },
    { ...h, reservation: { ...h.reservation, status: 'ACCEPTED' } },
    { ...h, reservation: { ...h.reservation, currency: 'USD' } },
    { ...h, reservation: { ...h.reservation, priceSnapshotMinor: 100 } },
    { ...h, bookingPayment: { ...h.bookingPayment, travelerUserId: 'other' } },
    { ...h, bookingPayment: { ...h.bookingPayment, status: 'CREATED' } },
  ]) {
    expect(verifiedPayAtHostReservation(bad, quote, owner)).toBe(false);
  }
  const { result } = renderHook(() => useCheckoutBooking(), { wrapper });
  mockPost.mockResolvedValueOnce({
    success: true,
    data: { ...h, reservation: undefined },
  });
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        bookingRequestId: bookingId,
        paymentMode: 'PAY_AT_HOST',
        reviewedBooking: booking(),
      }),
    ).rejects.toThrow('not verified');
  });
  expect(mockSaveVoucher).not.toHaveBeenCalled();
});
