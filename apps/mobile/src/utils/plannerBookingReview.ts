import type { BookingRequest } from '../types/local.types';
const object = (v: unknown): Record<string, any> | null =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? (v as Record<string, any>)
    : null;
const id = (v: unknown): v is string =>
  typeof v === 'string' && !!v && v.trim() === v;
const statusCodes = [
  'REQUESTED',
  'PENDING',
  'ACCEPTED',
  'CONFIRMED',
  'COMPLETED',
  'DECLINED',
  'REJECTED',
  'CANCELLED',
  'EXPIRED',
];
export function plannerBookingStatus(value: unknown): string {
  const status = typeof value === 'string' ? value.toUpperCase() : '';
  return statusCodes.includes(status) ? status : 'STATUS UNAVAILABLE';
}
export function plannerBookingReference(value: unknown): string {
  return id(value) ? value : 'Reference unavailable';
}
export function plannerGuestLabel(value: unknown): string | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
    ? `${value} ${value === 1 ? 'guest' : 'guests'}`
    : null;
}
function linkedReservation(row: Record<string, any>) {
  if (row.reservation == null) return null;
  const r = object(row.reservation);
  return r && id(r.id) && r.bookingRequestId === row.id ? r : null;
}
/** An owned traveler response may have either or both server trip links. Do
 * not infer one from free text, and fail closed on conflicting links/IDs. */
export function reviewedTripBookings(
  rows: unknown,
  tripId: unknown,
): BookingRequest[] {
  if (!id(tripId) || !Array.isArray(rows)) return [];
  const found = new Map<string, BookingRequest>(),
    ambiguous = new Set<string>();
  for (const value of rows) {
    const row = object(value);
    if (!row || !id(row.id)) continue;
    const reservation = linkedReservation(row);
    if (row.reservation != null && !reservation) {
      ambiguous.add(row.id);
      continue;
    }
    const refs = [row.tripId, reservation?.tripId].filter(v => v != null);
    if (!refs.length || refs.some(v => v !== tripId)) {
      ambiguous.add(row.id);
      continue;
    }
    const prior = found.get(row.id);
    if (prior) {
      const identity = (b: any) =>
        JSON.stringify([
          b.tripId ?? null,
          b.reservation?.tripId ?? null,
          b.reservation?.id ?? null,
          b.status ?? null,
          b.reservation?.status ?? null,
          b.bookingReference ?? null,
          b.priceSnapshotMinor ?? null,
          b.currency ?? null,
          b.bookingDate ?? null,
          b.checkInDate ?? null,
          b.checkOutDate ?? null,
        ]);
      if (identity(prior) !== identity(row)) ambiguous.add(row.id);
    } else found.set(row.id, row as BookingRequest);
  }
  return [...found.values()].filter(row => !ambiguous.has(row.id));
}
/** A legacy operation id is only a review hint, never a stop attachment or
 * issued credential. Match current owned trip booking identity exactly. */
export function relatedStopBooking(
  rows: unknown,
  tripId: unknown,
  stop: unknown,
): BookingRequest | null {
  const op = object(stop)?.clientOperationId;
  if (typeof op !== 'string' || !op.startsWith('booking_')) return null;
  const token = op.slice('booking_'.length);
  if (!id(token)) return null;
  const candidates = reviewedTripBookings(rows, tripId).filter(
    b => b.id === token || b.reservation?.id === token,
  );
  return candidates.length === 1 ? candidates[0] : null;
}
function dateOnly(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const m = /^(\d{4}-\d{2}-\d{2})(?:T.*)?$/.exec(value);
  if (!m || (value.includes('T') && !Number.isFinite(Date.parse(value))))
    return null;
  const date = new Date(m[1] + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === m[1]
    ? m[1]
    : null;
}
export function plannerBookingOnDate(
  booking: BookingRequest,
  date: unknown,
): boolean {
  const target = dateOnly(date);
  if (!target) return false;
  const reservation = booking.reservation;
  const bookedStart = dateOnly(booking.checkInDate ?? booking.bookingDate);
  const reservationStart = dateOnly(
    reservation?.startAt ?? reservation?.bookingDate,
  );
  if (bookedStart && reservationStart && bookedStart !== reservationStart)
    return false;
  const start = bookedStart ?? reservationStart;
  if (!start) return false;
  const bookingEnd = dateOnly(booking.checkOutDate),
    reservationEnd = dateOnly(reservation?.endAt);
  if (bookingEnd && reservationEnd && bookingEnd !== reservationEnd)
    return false;
  if (
    (booking.checkOutDate != null && !bookingEnd) ||
    (reservation?.endAt != null && !reservationEnd)
  )
    return false;
  const end = bookingEnd ?? reservationEnd;
  if (end && end < start) return false;
  return end ? target >= start && target <= end : target === start;
}
