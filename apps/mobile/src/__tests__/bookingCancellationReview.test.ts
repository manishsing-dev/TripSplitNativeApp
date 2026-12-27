import {
  cancellationMessage,
  reviewCancellationPreflight,
  reviewCancellationReadback,
  type CancellationScope,
} from '../utils/bookingCancellationReview';
const scope: CancellationScope = {
  bookingId: 'booking-a',
  owner: 'account-a',
  region: 'IN',
  epoch: 1,
};
const before = {
  id: scope.bookingId,
  travelerUserId: scope.owner,
  regionCode: scope.region,
  status: 'confirmed',
  paymentMode: 'ONLINE_ESCROW',
  reservation: {
    id: 'reservation-a',
    bookingRequestId: scope.bookingId,
    status: 'confirmed',
    travelerUserId: scope.owner,
    regionCode: scope.region,
  },
};
const cancelled = {
  ...before,
  status: 'cancelled',
  reservation: { ...before.reservation, status: 'cancelled' },
};
const ok = (data: any) => ({ success: true, data });
it('requires exact current booking, scope, ack and linked cancellation; only actual online review/null proof', () => {
  expect(reviewCancellationPreflight(ok(before), scope)).toEqual(before);
  expect(
    reviewCancellationPreflight(ok({ ...before, travelerUserId: 'B' }), scope),
  ).toBeNull();
  expect(
    reviewCancellationPreflight(ok({ ...before, regionCode: 'US' }), scope),
  ).toBeNull();
  expect(reviewCancellationPreflight(ok(cancelled), scope)).toBeNull();
  const ack = ok({
    ...before,
    status: 'cancelled',
    reservation: undefined,
    refundStatus: 'review_required',
    refundAmountMinor: null,
    refundRecord: null,
  });
  expect(
    reviewCancellationReadback(before, ack, ok(cancelled), scope)?.refundStatus,
  ).toBe('review_required');
  expect(
    reviewCancellationReadback(
      before,
      ack,
      ok({ ...cancelled, reservation: undefined }),
      scope,
    ),
  ).toBeNull();
  expect(
    reviewCancellationReadback(
      before,
      ack,
      ok({
        ...cancelled,
        reservation: { ...cancelled.reservation, id: 'other' },
      }),
      scope,
    ),
  ).toBeNull();
  expect(
    reviewCancellationReadback(
      before,
      ack,
      ok({
        ...cancelled,
        reservation: { ...cancelled.reservation, status: 'confirmed' },
      }),
      scope,
    ),
  ).toBeNull();
  expect(
    reviewCancellationReadback(
      before,
      { success: false, data: cancelled },
      ok(cancelled),
      scope,
    ),
  ).toBeNull();
  expect(
    reviewCancellationReadback(
      before,
      ok({ ...cancelled, id: 'other' }),
      ok(cancelled),
      scope,
    ),
  ).toBeNull();
  expect(
    reviewCancellationReadback(
      before,
      ok({
        ...cancelled,
        refundStatus: 'review_required',
        refundAmountMinor: 0,
        refundRecord: null,
      }),
      ok(cancelled),
      scope,
    )?.refundStatus,
  ).toBe('unknown');
  expect(
    reviewCancellationReadback(before, ok(cancelled), ok(cancelled), scope)
      ?.refundStatus,
  ).toBe('unknown');
});
it('pay at host explicitly no online refund only with exact same mode and zero, legacy missing proof stays unknown', () => {
  const host = { ...before, paymentMode: 'PAY_AT_HOST' };
  const current = { ...cancelled, paymentMode: 'PAY_AT_HOST' };
  expect(
    reviewCancellationReadback(
      host,
      ok({
        ...current,
        refundStatus: 'not_applicable',
        refundAmountMinor: 0,
        refundRecord: null,
      }),
      ok(current),
      scope,
    )?.refundStatus,
  ).toBe('not_applicable');
  expect(
    reviewCancellationReadback(
      host,
      ok({
        ...current,
        refundStatus: 'not_applicable',
        refundAmountMinor: null,
        refundRecord: null,
      }),
      ok(current),
      scope,
    )?.refundStatus,
  ).toBe('unknown');
  expect(
    reviewCancellationReadback(
      host,
      ok({
        ...current,
        refundStatus: 'not_applicable',
        refundAmountMinor: 0,
        refundRecord: null,
      }),
      ok(cancelled),
      scope,
    )?.refundStatus,
  ).toBe('unknown');
  expect(cancellationMessage('review_required')).toContain(
    'no refund amount or transfer is confirmed',
  );
  expect(cancellationMessage('unknown')).toContain('unavailable');
  expect(cancellationMessage('not_applicable')).toContain(
    'No online payment refund applies',
  );
});
