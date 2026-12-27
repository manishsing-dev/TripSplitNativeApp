export type CancellationScope = {
  bookingId: string;
  owner: string;
  epoch: number;
  region: string;
};
export type CancellationRefundStatus =
  'review_required' | 'not_applicable' | 'unknown';
const object = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : null;
const nonempty = (v: unknown): v is string =>
  typeof v === 'string' && !!v && v.trim() === v;
export const isCancelledBookingStatus = (v: unknown) =>
  typeof v === 'string' && v.toLowerCase() === 'cancelled';

/** Authenticated successful read from the current server scope. Legacy rows may
 * lack raw owner/region, but explicit mismatches are never accepted. */
export function ownedCancellationBooking(
  raw: unknown,
  scope: CancellationScope,
) {
  const response = object(raw),
    row = object(response?.data);
  if (
    !response ||
    response.success !== true ||
    !row ||
    row.id !== scope.bookingId ||
    !nonempty(scope.owner) ||
    (row.travelerUserId != null && row.travelerUserId !== scope.owner) ||
    (row.regionCode != null && row.regionCode !== scope.region)
  )
    return null;
  return row;
}
function validReservation(value: unknown, scope: CancellationScope) {
  const row = object(value);
  if (
    !row ||
    !nonempty(row.id) ||
    row.bookingRequestId !== scope.bookingId ||
    (row.travelerUserId != null && row.travelerUserId !== scope.owner) ||
    (row.regionCode != null && row.regionCode !== scope.region)
  )
    return null;
  return row;
}
export function reviewCancellationPreflight(
  raw: unknown,
  scope: CancellationScope,
) {
  const row = ownedCancellationBooking(raw, scope);
  if (
    !row ||
    !['requested', 'pending', 'accepted', 'confirmed'].includes(
      String(row.status).toLowerCase(),
    ) ||
    (row.reservation != null && !validReservation(row.reservation, scope))
  )
    return null;
  return row;
}
export function reviewCancellationReadback(
  before: Record<string, any>,
  ackRaw: unknown,
  readRaw: unknown,
  scope: CancellationScope,
) {
  const ack = ownedCancellationBooking(ackRaw, scope),
    current = ownedCancellationBooking(readRaw, scope);
  if (
    !ack ||
    !current ||
    !isCancelledBookingStatus(ack.status) ||
    !isCancelledBookingStatus(current.status)
  )
    return null;
  const prior =
    before.reservation == null
      ? null
      : validReservation(before.reservation, scope);
  const after =
    current.reservation == null
      ? null
      : validReservation(current.reservation, scope);
  if (
    (before.reservation != null && !prior) ||
    (current.reservation != null && !after) ||
    (prior && (!after || after.id !== prior.id)) ||
    (after && !isCancelledBookingStatus(after.status))
  )
    return null;
  const mode = before.paymentMode;
  let refundStatus: CancellationRefundStatus = 'unknown';
  if (
    mode === ack.paymentMode &&
    mode === current.paymentMode &&
    ack.refundRecord === null
  ) {
    if (
      mode === 'ONLINE_ESCROW' &&
      ack.refundStatus === 'review_required' &&
      ack.refundAmountMinor === null
    )
      refundStatus = 'review_required';
    else if (
      mode === 'PAY_AT_HOST' &&
      ack.refundStatus === 'not_applicable' &&
      ack.refundAmountMinor === 0
    )
      refundStatus = 'not_applicable';
  }
  return { booking: current, refundStatus };
}
export function cancellationMessage(
  refundStatus: CancellationRefundStatus,
): string {
  if (refundStatus === 'review_required')
    return 'Booking cancelled. Any refund requires review; no refund amount or transfer is confirmed.';
  if (refundStatus === 'not_applicable')
    return 'Booking cancelled. No online payment refund applies.';
  return 'Booking cancelled. Refund status is unavailable; no refund amount or transfer is confirmed.';
}
