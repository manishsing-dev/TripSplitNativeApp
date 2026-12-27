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
  useCancelBookingRequest,
} from '../hooks/useLocal';

const mockStorage = new Map<string, string>();
const mockGetBooking = jest.fn();
const mockGetReservation = jest.fn();
const mockGetBookings = jest.fn();
const mockCancelBooking = jest.fn();
let mockRegion = 'IN';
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
    cancelBookingRequest: (...args: any[]) => mockCancelBooking(...args),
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
jest.mock('../stores/region.store', () => ({
  useRegionStore: Object.assign(jest.fn(), {
    getState: () => ({ regionCode: mockRegion }),
  }),
}));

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
      serviceName: ref + ' service',
      fulfillmentPayload: { mode: 'OTP_START_END', rideStartOtp: 'DUMMY-OTP' },
      service: {
        id: 'service-fixture',
        serviceName: ref + ' service',
        attributes: {
          vaultPin: 'DUMMY-PIN',
          otherNested: { wifiPassword: 'DUMMY-WIFI' },
        },
      },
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
  mockCancelBooking.mockReset();
  mockRegion = 'IN';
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
  expect(vault.getVoucher('REF-A')?.serviceName).toBe('REF-A service');
  expect(vault.getVoucher('REF-A')?.fulfillmentPayload).toBeUndefined();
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
  expect(vault.getVoucher('REF-B')?.serviceName).toBe('REF-B service');
  expect(vault.getVoucher('REF-B')?.fulfillmentPayload).toBeUndefined();
  expect(vault.getVoucher('REF-A')).toBeNull();
  bindSyncAccount(null);
  expect(vault.getBookings()).toEqual([]);
  expect(vault.getVoucher('REF-B')).toBeNull();
  bindSyncAccount('account-A', true);
  expect(vault.getVoucher('REF-A')?.serviceName).toBe('REF-A service');
  expect(vault.getVoucher('REF-A')?.fulfillmentPayload).toBeUndefined();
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
    expect(vault.getVoucher('REF-A')?.serviceName).toBe('REF-A service');
    expect(vault.getVoucher('REF-A')?.fulfillmentPayload).toBeUndefined();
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

it('raw old scoped credential rows remain physically intact but never hydrate secrets; new snapshots preserve safe metadata only', () => {
  const a = booking();
  a.service = {
    id: 'svc-fixture',
    serviceName: 'Synthetic service',
    attributes: {
      vaultPin: 'DUMMY-RAW-PIN',
      nested: { wifiPassword: 'DUMMY-RAW-WIFI' },
    },
  };
  a.reservation.bookingRequest = { ...a, reservation: undefined };
  vault.saveBookings([a]);
  expect(vault.getBookingDetail(a.id)?.bookingReference).toBe('REF-A');
  expect(vault.getBookingDetail(a.id)?.currency).toBe('KWD');
  expect(vault.getBookingDetail(a.id)?.service?.serviceName).toBe(
    'Synthetic service',
  );
  expect(JSON.stringify([...mockStorage.values()])).not.toContain('DUMMY-RAW');
  expect(JSON.stringify([...mockStorage.values()])).not.toContain('DUMMY-OTP');
  // Simulate pre-upgrade scoped JSON with proofless credentials.
  const reservationKey = [...mockStorage.keys()].find(k =>
    k.includes(':reservation:'),
  )!;
  const bookingKey = [...mockStorage.keys()].find(
    k => k.includes(':booking:') && k.endsWith(a.id),
  )!;
  const rawReservation = JSON.stringify(a.reservation);
  const rawBooking = JSON.stringify(a);
  mockStorage.set(reservationKey, rawReservation);
  mockStorage.set(bookingKey, rawBooking);
  expect(JSON.stringify(vault.getVoucher('REF-A'))).not.toMatch(
    /DUMMY-(?:OTP|RAW|PIN|WIFI)/,
  );
  expect(JSON.stringify(vault.getBookingDetail(a.id))).not.toMatch(
    /DUMMY-(?:OTP|RAW|PIN|WIFI)/,
  );
  expect(vault.getVoucher('REF-A')?.bookingReference).toBe('REF-A');
  expect(mockStorage.get(reservationKey)).toBe(rawReservation);
  expect(mockStorage.get(bookingKey)).toBe(rawBooking);
});

it('online list/detail/reservation responses strip raw and proofless credentials before query consumers see them', async () => {
  const a = booking();
  a.service = {
    id: 'svc-fixture',
    serviceName: 'Synthetic service',
    attributes: { vaultPin: 'DUMMY-RAW-PIN' },
  };
  mockGetBooking.mockResolvedValue(ok(a));
  mockGetReservation.mockResolvedValue(ok(a.reservation));
  mockGetBookings.mockResolvedValue(ok([a]));
  const detail = renderHook(() => useTravelerBookingDetail(a.id), { wrapper });
  const reservation = renderHook(
    () => useTravelerReservationDetail(a.reservation.id),
    { wrapper },
  );
  const list = renderHook(() => useTravelerBookings(), { wrapper });
  await waitFor(() => expect(detail.result.current.data?.id).toBe(a.id));
  await waitFor(() =>
    expect(reservation.result.current.data?.id).toBe(a.reservation.id),
  );
  await waitFor(() => expect(list.result.current.data?.[0]?.id).toBe(a.id));
  for (const result of [
    detail.result.current.data,
    reservation.result.current.data,
    list.result.current.data,
  ]) {
    expect(JSON.stringify(result)).not.toMatch(/DUMMY-(?:OTP|RAW|PIN|WIFI)/);
  }
  expect(detail.result.current.data.currency).toBe('KWD');
});

function cancellationFixture() {
  const original = booking('cancel-fixture', 'CANCEL-REF');
  const before = {
    ...original,
    travelerUserId: 'account-A',
    regionCode: 'IN',
    paymentMode: 'ONLINE_ESCROW',
  };
  const after = {
    ...before,
    status: 'cancelled',
    reservation: { ...before.reservation, status: 'cancelled' },
  };
  return {
    before,
    after,
    scope: {
      bookingId: before.id,
      owner: 'account-A',
      epoch: getSessionEpoch(),
      region: 'IN',
    },
  };
}
it('current cancellation uses exact preflight/ack/readback and prevents stale same-owner active list/detail/voucher resurrection', async () => {
  const { before, after, scope } = cancellationFixture();
  vault.saveBookings([before]);
  mockGetBooking
    .mockResolvedValueOnce(ok(before))
    .mockResolvedValueOnce(ok(after));
  mockCancelBooking.mockResolvedValue(
    ok({
      ...after,
      reservation: undefined,
      refundStatus: 'review_required',
      refundAmountMinor: null,
      refundRecord: null,
    }),
  );
  const { result } = renderHook(() => useCancelBookingRequest(), { wrapper });
  let received: any;
  await act(async () => {
    received = await result.current.mutateAsync(scope);
  });
  expect(received).toEqual({ refundStatus: 'review_required' });
  expect(mockGetBooking).toHaveBeenCalledTimes(2);
  expect(mockCancelBooking).toHaveBeenCalledTimes(1);
  expect(vault.getBookingDetail(before.id)?.status).toBe('cancelled');
  expect(vault.saveBookings([before], scope.epoch, true)).toBe(true);
  expect(vault.maskCancelledBooking(before)?.status).toBe('cancelled');
  expect(vault.saveVoucher(before.reservation, scope.epoch)).toBe(false);
  expect(vault.maskCancelledVoucher(before.reservation)?.status).toBe(
    'cancelled',
  );
  const contradictory = {
    ...after,
    reservation: { ...after.reservation, id: 'replacement-res' },
  };
  expect(vault.saveBookings([contradictory], scope.epoch, true)).toBe(true);
  expect(vault.maskCancelledBooking(contradictory)?.reservation?.id).toBe(
    after.reservation.id,
  );
  expect(vault.saveVoucher(contradictory.reservation, scope.epoch)).toBe(false);
  expect(vault.getBookings()[0]?.status).toBe('cancelled');
  mockGetBooking.mockResolvedValueOnce(ok(before));
  await act(async () => {
    await expect(result.current.mutateAsync(scope)).rejects.toThrow('Review');
  });
  expect(mockCancelBooking).toHaveBeenCalledTimes(1);
  bindSyncAccount('account-B', true);
  expect(vault.maskCancelledBooking(before)?.status).toBe('CONFIRMED');
});
it('account/region change during preflight prevents dispatch and old wrong/denied payload not accepted', async () => {
  const { before, scope } = cancellationFixture();
  let release: (value: any) => void = () => {};
  mockGetBooking.mockImplementationOnce(() => new Promise(r => (release = r)));
  const { result } = renderHook(() => useCancelBookingRequest(), { wrapper });
  let running: Promise<any>;
  await act(async () => {
    running = result.current.mutateAsync(scope).catch(e => e);
  });
  await waitFor(() => expect(mockGetBooking).toHaveBeenCalledTimes(1));
  bindSyncAccount('account-B', true);
  release(ok(before));
  await act(async () => {
    await running!;
  });
  expect(mockCancelBooking).not.toHaveBeenCalled();
  bindSyncAccount('account-A', true);
  const newer = { ...scope, epoch: getSessionEpoch() };
  mockRegion = 'US';
  await act(async () => {
    await expect(result.current.mutateAsync(newer)).rejects.toThrow(
      'region changed',
    );
  });
  expect(mockCancelBooking).not.toHaveBeenCalled();
});
it('old ack missing refund fields is unknown and bad readback never marks terminal', async () => {
  const { before, after, scope } = cancellationFixture();
  const { result } = renderHook(() => useCancelBookingRequest(), { wrapper });
  mockGetBooking
    .mockResolvedValueOnce(ok(before))
    .mockResolvedValueOnce(ok({ ...after, reservation: undefined }));
  mockCancelBooking.mockResolvedValue(ok(after));
  await act(async () => {
    await expect(result.current.mutateAsync(scope)).rejects.toThrow(
      'readback unavailable',
    );
  });
  expect(vault.getBookingDetail(before.id)).toBeNull();
  mockGetBooking
    .mockResolvedValueOnce(ok(before))
    .mockResolvedValueOnce(ok(after));
  let response: any;
  await act(async () => {
    response = await result.current.mutateAsync(scope);
  });
  expect(response).toEqual({ refundStatus: 'unknown' });
  expect(vault.getBookingDetail(before.id)?.status).toBe('cancelled');
});
