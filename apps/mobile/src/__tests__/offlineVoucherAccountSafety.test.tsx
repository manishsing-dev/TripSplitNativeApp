import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { bindSyncAccount, getSessionEpoch } from '../db/sessionEpoch';
import { offlineVoucherVault as vault } from '../services/local/offlineVoucherVault';
import {
  useTravelerBookingDetail,
  useTravelerBookings,
  useTravelerReservationDetail,
} from '../hooks/useLocal';

const mockStorage = new Map<string, string>();
const mockGetBooking = jest.fn();
const mockGetReservation = jest.fn();
const mockGetBookings = jest.fn();
let mockOnline = true;
jest.mock('../core/storage/MMKVStorage', () => ({
  MMKVStorage: {
    getString: (key: string) => mockStorage.get(key),
    setItem: (key: string, value: string) => mockStorage.set(key, value),
    getObject: (key: string) =>
      mockStorage.has(key) ? JSON.parse(mockStorage.get(key)!) : undefined,
    setObject: (key: string, value: unknown) =>
      mockStorage.set(key, JSON.stringify(value)),
    deleteItem: (key: string) => mockStorage.delete(key),
  },
}));
jest.mock('../services/api/local', () => ({
  localDiscoverApi: {
    getTravelerBookings: (...args: any[]) => mockGetBookings(...args),
    getTravelerBookingDetail: (...args: any[]) => mockGetBooking(...args),
    getTravelerReservationDetail: (...args: any[]) =>
      mockGetReservation(...args),
  },
  localVendorApi: {},
  localAdminApi: {},
  localMasterApi: {},
  localServicesApi: {},
}));
jest.mock('../services/network/networkState', () => ({
  networkStateService: { getStatus: () => ({ isOnline: mockOnline }) },
}));
jest.mock('../stores/auth.store', () => ({ useAuthStore: jest.fn() }));
jest.mock('../stores/region.store', () => ({ useRegionStore: jest.fn() }));

function booking(id = 'booking-a', ref = 'REF-A'): any {
  return {
    id,
    bookingReference: ref,
    status: 'CONFIRMED',
    currency: 'KWD',
    priceSnapshotMinor: 12345,
    reservation: {
      id: 'res-' + id,
      bookingRequestId: id,
      bookingReference: ref,
      status: 'CONFIRMED',
      currency: 'KWD',
      priceSnapshotMinor: 12345,
      bookingDate: '2026-01-01',
      fulfillmentPayload: { mode: 'OTP_START_END', rideStartOtp: 'DUMMY-OTP' },
    },
  };
}
const offline = Object.assign(new Error('offline'), {
  statusCode: 0,
  code: 'NETWORK_OFFLINE',
});
const denied = (statusCode: number) =>
  Object.assign(new Error('denied'), { statusCode });
const ok = (data: any) => ({ success: true, data });
let client: ReturnType<typeof createTestQueryClient>;
const wrapper = ({ children }: React.PropsWithChildren) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);
beforeEach(() => {
  mockStorage.clear();
  mockGetBooking.mockReset();
  mockGetReservation.mockReset();
  mockGetBookings.mockReset();
  mockOnline = true;
  bindSyncAccount('account-A', true);
  client = createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});
afterEach(() => {
  client.clear();
  bindSyncAccount(null);
});

it('isolates exact owner including identical record IDs; old unscoped data is inaccessible and retained', () => {
  const a = booking();
  mockStorage.set('voucher_vault_res_legacy', JSON.stringify(a.reservation));
  expect(vault.saveBookings([a])).toBe(true);
  expect(vault.getVoucher('REF-A')?.fulfillmentPayload?.rideStartOtp).toBe(
    'DUMMY-OTP',
  );
  expect(vault.getBookingDetail(a.id)?.priceSnapshotMinor).toBe(12345);
  const epochA = getSessionEpoch();
  bindSyncAccount('account-B', true);
  expect(vault.getBookings()).toEqual([]);
  expect(vault.getVoucher('REF-A')).toBeNull();
  expect(vault.getBookingDetail(a.id)).toBeNull();
  expect(vault.saveBookings([a], epochA)).toBe(false);
  expect(vault.saveVoucher(a.reservation, epochA)).toBe(false);
  const b = booking(a.id, 'REF-B');
  b.reservation.fulfillmentPayload.rideStartOtp = 'B-DUMMY';
  vault.saveBookings([b]);
  expect(vault.getVoucher('REF-B')?.fulfillmentPayload?.rideStartOtp).toBe(
    'B-DUMMY',
  );
  expect(vault.getVoucher('REF-A')).toBeNull();
  bindSyncAccount(null);
  expect(vault.getBookings()).toEqual([]);
  expect(vault.getVoucher('REF-B')).toBeNull();
  bindSyncAccount('account-A', true);
  expect(vault.getVoucher('REF-A')?.fulfillmentPayload?.rideStartOtp).toBe(
    'DUMMY-OTP',
  );
  expect(vault.getVoucher('legacy')).toBeNull();
  expect(mockStorage.has('voucher_vault_res_legacy')).toBe(true);
});

it('does not fabricate a confirmed voucher or nominal currency and merges actual detail without losing other owned records', () => {
  const a = booking();
  const b = booking('booking-b', 'REF-B');
  vault.saveBookings([a, b], getSessionEpoch(), true);
  vault.saveBookings([
    {
      id: a.id,
      bookingReference: a.bookingReference,
      status: 'ACCEPTED',
      fulfillmentPayload: { rideStartOtp: 'DUMMY-UNVERIFIED' },
    } as any,
  ]);
  const current = vault.getBookingDetail(a.id)!;
  expect(current.status).toBe('ACCEPTED');
  expect(current.reservation).toBeUndefined();
  expect(current.fulfillmentPayload).toBeUndefined();
  expect(current.currency).toBeUndefined();
  expect(current.priceSnapshotMinor).toBeUndefined();
  expect(vault.getVoucher(a.reservation.id)).toBeNull();
  expect(vault.getVoucher('REF-A')).toBeNull();
  expect(
    vault
      .getBookings()
      .map(x => x.id)
      .sort(),
  ).toEqual([a.id, b.id].sort());
  expect(vault.getVoucher('REF-B')?.currency).toBe('KWD');
});

it.each([401, 403, 404])(
  'explicit %s denial cannot hydrate cached list/detail/voucher or expose stale aliases',
  async status => {
    const a = booking();
    vault.saveBookings([a], getSessionEpoch(), true);
    mockOnline = false;
    mockGetBooking.mockRejectedValue(denied(status));
    const { result } = renderHook(() => useTravelerBookingDetail(a.id), {
      wrapper,
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(vault.getBookingDetail(a.id)).toBeNull();
    expect(vault.getBookingDetail(a.reservation.id)).toBeNull();
    expect(vault.getVoucher('REF-A')).toBeNull();
    expect(vault.getBookings()).toEqual([]);
    mockGetBooking.mockResolvedValueOnce(ok(a));
    await act(async () => {
      await result.current.refetch();
    });
    await waitFor(() => expect(result.current.data?.id).toBe(a.id));
    expect(vault.getVoucher('REF-A')?.fulfillmentPayload?.rideStartOtp).toBe(
      'DUMMY-OTP',
    );
  },
);

it('legitimate same-account offline detail and list remain available; denied reservation suppresses related credential', async () => {
  const a = booking();
  vault.saveBookings([a], getSessionEpoch(), true);
  mockGetBookings.mockRejectedValue(offline);
  mockGetBooking.mockRejectedValue(offline);
  mockGetReservation.mockRejectedValue(offline);
  const list = renderHook(() => useTravelerBookings(), { wrapper });
  const detail = renderHook(() => useTravelerBookingDetail(a.id), { wrapper });
  const reservation = renderHook(
    () => useTravelerReservationDetail(a.reservation.id),
    { wrapper },
  );
  await waitFor(() => expect(list.result.current.data?.length).toBe(1));
  await waitFor(() => expect(detail.result.current.data?.id).toBe(a.id));
  await waitFor(() =>
    expect(reservation.result.current.data?.id).toBe(a.reservation.id),
  );
  mockGetReservation.mockRejectedValue(denied(403));
  await act(async () => {
    await reservation.result.current.refetch();
  });
  await waitFor(() => expect(reservation.result.current.data).toBeUndefined());
  expect(vault.getVoucher('REF-A')).toBeNull();
  expect(vault.getBookingDetail(a.id)).toBeNull();
  await waitFor(() => expect(detail.result.current.data).toBeUndefined());
  await waitFor(() => expect(list.result.current.data).toEqual([]));
});

it('delayed owned response after account switch or logout cannot write or reveal stale voucher', async () => {
  const a = booking();
  let finish: (value: unknown) => void = () => {};
  mockGetBooking.mockImplementationOnce(
    () =>
      new Promise(resolve => {
        finish = resolve;
      }),
  );
  mockGetBooking.mockRejectedValue(offline);
  const { result } = renderHook(() => useTravelerBookingDetail(a.id), {
    wrapper,
  });
  await waitFor(() => expect(mockGetBooking).toHaveBeenCalledTimes(1));
  act(() => bindSyncAccount('account-B', true));
  await act(async () => {
    finish(ok(a));
  });
  expect(result.current.data).toBeUndefined();
  expect(vault.getVoucher('REF-A')).toBeNull();
  act(() => bindSyncAccount(null));
  expect(result.current.data).toBeUndefined();
  expect(vault.getBookings()).toEqual([]);
});
