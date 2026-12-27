import {
  bookingSnapshotMoney,
  type BookingSnapshotMoney,
} from './bookingSnapshotMoney';

export type ReviewedBookingQuote = BookingSnapshotMoney & {
  bookingId: string;
  businessId?: string;
  serviceId?: string;
};
export type ReviewedCheckoutIntent = ReviewedBookingQuote & {
  provider: 'razorpay' | 'stripe';
  orderId: string;
};

export const onlineCheckoutUnavailable = () =>
  Object.assign(
    new Error(
      'Secure online payment verification is unavailable. Your booking request may remain pending; do not pay again until the existing payment status is verified.',
    ),
    { code: 'ONLINE_CHECKOUT_UNAVAILABLE', statusCode: 503 },
  );

const id = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.trim() === value;
const object = (value: unknown): Record<string, any> | null =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;

/** Only use the authoritative saved gross, never a local estimate or a
 * missing-currency fallback. The saved breakdown, when present, must agree. */
export function reviewBookingQuote(
  value: unknown,
  expectedBookingId?: string,
  allowKnownZero = false,
): ReviewedBookingQuote | null {
  const row = object(value);
  if (
    !row ||
    !id(row.id) ||
    (expectedBookingId !== undefined && row.id !== expectedBookingId) ||
    row._isOfflineCached === true
  )
    return null;
  const money = bookingSnapshotMoney(row.priceSnapshotMinor, row.currency);
  if (!money || (!allowKnownZero && money.minor <= 0)) return null;
  if (row.priceBreakdown !== undefined && row.priceBreakdown !== null) {
    const breakdown = object(row.priceBreakdown);
    if (
      !breakdown ||
      breakdown.travelerPaysMinor !== money.minor ||
      breakdown.currency !== money.currency
    )
      return null;
  }
  return {
    ...money,
    bookingId: row.id,
    ...(id(row.businessId) ? { businessId: row.businessId } : {}),
    ...(id(row.serviceId) ? { serviceId: row.serviceId } : {}),
  };
}

function paymentMatches(
  result: Record<string, any>,
  quote: ReviewedBookingQuote,
  owner: string,
  mode: 'ONLINE_ESCROW' | 'PAY_AT_HOST',
) {
  const payment = object(result.bookingPayment);
  return (
    payment &&
    id(owner) &&
    id(payment.id) &&
    payment.bookingRequestId === quote.bookingId &&
    (!quote.businessId || payment.businessId === quote.businessId) &&
    (!quote.serviceId || payment.serviceId === quote.serviceId) &&
    payment.travelerUserId === owner &&
    payment.paymentMode === mode &&
    result.paymentMode === mode &&
    payment.grossAmountMinor === quote.minor &&
    payment.currency === quote.currency &&
    (payment.bookingCurrency == null ||
      payment.bookingCurrency === quote.currency)
  );
}

/** Review only, never authorizes initiating a gateway. A valid old CREATED
 * intent may display exact pending amount, without launching or polling it.
 * No synthetic/mock order or missing identity is treated as a real intent. */
export function reviewExistingCheckoutIntent(
  value: unknown,
  quote: ReviewedBookingQuote,
  owner: string,
): ReviewedCheckoutIntent | null {
  const result = object(value);
  if (
    !result ||
    quote.minor <= 0 ||
    !paymentMatches(result, quote, owner, 'ONLINE_ESCROW') ||
    result.requiresGatewayCheckout !== true ||
    result.bookingPayment.status !== 'CREATED' ||
    !['razorpay', 'stripe'].includes(result.provider) ||
    result.provider !== result.bookingPayment.provider ||
    result.amountMinor !== quote.minor ||
    result.currency !== quote.currency ||
    (result.fxSnapshot?.bookingCurrency != null &&
      result.fxSnapshot.bookingCurrency !== quote.currency) ||
    !id(result.orderId) ||
    result.orderId !== result.bookingPayment.providerOrderId ||
    /mock|synthetic|fake/i.test(result.orderId)
  )
    return null;
  if (
    result.provider === 'razorpay' &&
    (!result.orderId.startsWith('order_') ||
      (result.keyId !== undefined &&
        (!id(result.keyId) || /mock|synthetic|fake/i.test(result.keyId))))
  )
    return null;
  if (
    result.provider === 'stripe' &&
    (!result.orderId.startsWith('pi_') ||
      (result.clientSecret !== undefined &&
        (!id(result.clientSecret) ||
          /mock|synthetic|fake/i.test(result.clientSecret))))
  )
    return null;
  return { ...quote, provider: result.provider, orderId: result.orderId };
}

/** Host-paid checkout is not an online capture; only an actual, associated
 * confirmed reservation and matching authoritative host-payment status count. */
export function verifiedPayAtHostReservation(
  value: unknown,
  quote: ReviewedBookingQuote,
  owner: string,
): boolean {
  const result = object(value);
  const reservation = object(result?.reservation);
  return Boolean(
    result &&
    paymentMatches(result, quote, owner, 'PAY_AT_HOST') &&
    result.requiresGatewayCheckout === false &&
    result.bookingPayment.status === 'PAY_AT_HOST_CONFIRMED' &&
    result.bookingPayment.provider === 'pay_at_host' &&
    !result.bookingPayment.providerOrderId &&
    reservation &&
    id(reservation.id) &&
    result.bookingPayment.reservationId === reservation.id &&
    reservation.bookingRequestId === quote.bookingId &&
    (!quote.businessId || reservation.businessId === quote.businessId) &&
    (!quote.serviceId || reservation.serviceId === quote.serviceId) &&
    reservation.paymentMode === 'PAY_AT_HOST' &&
    (reservation.travelerUserId == null ||
      reservation.travelerUserId === owner) &&
    String(reservation.status).toUpperCase() === 'CONFIRMED' &&
    reservation.priceSnapshotMinor === quote.minor &&
    reservation.currency === quote.currency,
  );
}
