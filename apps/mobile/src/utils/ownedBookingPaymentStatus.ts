import {
  reviewBookingQuote,
  type ReviewedBookingQuote,
} from './bookingCheckoutReview';

export type OwnedCaptureStatus =
  | 'not_started'
  | 'pending'
  | 'pay_at_host_confirmed'
  | 'pay_at_host_reservation'
  | 'review_required';
export type ReviewedOwnedPaymentStatus = {
  quote: ReviewedBookingQuote;
  captureStatus: OwnedCaptureStatus;
  paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
  reservationStatus: string | null;
  launchAllowed: false;
  captureVerified: false;
  fundsCaptured: false | null;
};

function object(value: unknown): Record<string, any> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
}

/** Exact interim owned status endpoint. Historical paid/captured status is
 * not provider proof. Reject mismatched quote/identity or a future launch or
 * capture schema rather than interpreting it as permission to initiate one. */
export function reviewOwnedPaymentStatus(
  value: unknown,
  booking: unknown,
  expectedId: string,
): ReviewedOwnedPaymentStatus | null {
  const row = object(value);
  const source = object(booking);
  const quote = reviewBookingQuote(booking, expectedId, true);
  const paymentMode = source?.paymentMode;
  if (
    !row ||
    !quote ||
    row.bookingRequestId !== expectedId ||
    !['ONLINE_ESCROW', 'PAY_AT_HOST'].includes(paymentMode) ||
    row.paymentMode !== paymentMode ||
    ![
      'pending',
      'accepted',
      'confirmed',
      'completed',
      'declined',
      'expired',
      'cancelled',
    ].includes(row.bookingStatus) ||
    ![
      null,
      'CREATED',
      'AUTHORIZED',
      'ESCROW_HELD',
      'PAY_AT_HOST_CONFIRMED',
      'LATE_CAPTURE_REFUND_PENDING',
      'REFUNDED',
      'PARTIALLY_REFUNDED',
      'FAILED',
    ].includes(row.recordedPaymentStatus) ||
    ![null, 'razorpay', 'stripe', 'mock', 'pay_at_host'].includes(
      row.provider,
    ) ||
    row.launchAllowed !== false ||
    row.captureVerified !== false ||
    !(row.fundsCaptured === null || row.fundsCaptured === false) ||
    !row.quote ||
    row.quote.amountMinor !== quote.minor ||
    row.quote.currency !== quote.currency ||
    row.quote.currencyExponent !== quote.exponent ||
    ![
      'not_started',
      'pending',
      'pay_at_host_confirmed',
      'pay_at_host_reservation',
      'review_required',
    ].includes(row.captureStatus)
  )
    return null;

  const reservation = object(row.reservation);
  if (
    row.reservation !== null &&
    (!reservation ||
      typeof reservation.id !== 'string' ||
      !reservation.id ||
      reservation.bookingRequestId !== expectedId ||
      (quote.businessId && reservation.businessId !== quote.businessId) ||
      (quote.serviceId && reservation.serviceId !== quote.serviceId) ||
      reservation.priceSnapshotMinor !== quote.minor ||
      reservation.currency !== quote.currency ||
      !['confirmed', 'completed', 'cancelled', 'no_show'].includes(
        reservation.status,
      ) ||
      reservation.paymentMode !== paymentMode)
  )
    return null;

  if (row.captureStatus === 'not_started') {
    if (
      ['confirmed', 'completed'].includes(row.bookingStatus) ||
      row.recordedPaymentStatus !== null ||
      row.provider !== null ||
      reservation ||
      row.fundsCaptured !== null ||
      row.providerMode !== null
    )
      return null;
  } else if (row.captureStatus === 'pending') {
    if (
      paymentMode !== 'ONLINE_ESCROW' ||
      !['pending', 'accepted', 'confirmed'].includes(row.bookingStatus) ||
      !['CREATED', 'AUTHORIZED'].includes(row.recordedPaymentStatus) ||
      !['razorpay', 'stripe'].includes(row.provider) ||
      reservation ||
      row.fundsCaptured !== null ||
      row.providerMode !== null
    )
      return null;
  } else if (
    row.captureStatus === 'pay_at_host_confirmed' ||
    row.captureStatus === 'pay_at_host_reservation'
  ) {
    if (
      paymentMode !== 'PAY_AT_HOST' ||
      !reservation ||
      !(
        (['accepted', 'confirmed'].includes(row.bookingStatus) &&
          reservation.status === 'confirmed') ||
        (row.bookingStatus === 'completed' &&
          reservation.status === 'completed') ||
        (row.bookingStatus === 'cancelled' &&
          ['cancelled', 'no_show'].includes(reservation.status))
      ) ||
      row.fundsCaptured !== false ||
      row.providerMode !== 'not_applicable' ||
      ![null, 'pay_at_host'].includes(row.provider) ||
      ![null, 'PAY_AT_HOST_CONFIRMED'].includes(row.recordedPaymentStatus) ||
      (row.provider === null && row.recordedPaymentStatus !== null)
    )
      return null;
    if (
      row.captureStatus === 'pay_at_host_confirmed' &&
      (row.provider !== 'pay_at_host' ||
        row.recordedPaymentStatus !== 'PAY_AT_HOST_CONFIRMED' ||
        !['confirmed', 'completed'].includes(reservation.status))
    )
      return null;
  } else if (row.fundsCaptured !== null || row.providerMode !== null)
    return null;

  return {
    quote,
    captureStatus: row.captureStatus,
    paymentMode,
    reservationStatus: reservation?.status ?? null,
    launchAllowed: false,
    captureVerified: false,
    fundsCaptured: row.fundsCaptured,
  };
}

export const ownedPaymentStatusLabel = (status: OwnedCaptureStatus): string => {
  switch (status) {
    case 'not_started':
      return 'No payment record found';
    case 'pending':
      return 'Payment verification pending';
    case 'pay_at_host_confirmed':
      return 'Pay-at-host reservation confirmed';
    case 'pay_at_host_reservation':
      return 'Pay-at-host reservation record';
    case 'review_required':
      return 'Payment review required';
  }
};
