/** Known server currency specs for authoritative booking snapshot minor values.
 * This is not the historical native expense-row exponent map. Unknown server
 * denominations cannot be decoded from a bare integer. */
const EXPONENTS: Readonly<Record<string, number>> = {
  JPY: 0,
  KRW: 0,
  VND: 0,
  CLP: 0,
  ISK: 0,
  BHD: 3,
  KWD: 3,
  OMR: 3,
  JOD: 3,
  INR: 2,
  USD: 2,
  EUR: 2,
  GBP: 2,
  AUD: 2,
  CAD: 2,
  CHF: 2,
  SGD: 2,
  AED: 2,
  SAR: 2,
  THB: 2,
  MYR: 2,
  IDR: 2,
  PHP: 2,
};

/** Explicit current server currency specs, for authoritative major/minor
 * amounts only (never historical native legacy raw rows). */
export function serverCurrencyExponent(currency: unknown): number | null {
  return typeof currency === 'string' &&
    Object.prototype.hasOwnProperty.call(EXPONENTS, currency)
    ? EXPONENTS[currency]!
    : null;
}

export interface BookingSnapshotMoney {
  currency: string;
  exponent: number;
  minor: number;
  major: number;
}

export function bookingSnapshotMoney(
  minor: unknown,
  currency: unknown,
): BookingSnapshotMoney | null {
  if (
    typeof currency !== 'string' ||
    !Object.prototype.hasOwnProperty.call(EXPONENTS, currency) ||
    typeof minor !== 'number' ||
    !Number.isSafeInteger(minor) ||
    minor < 0 ||
    minor > 2_147_483_647
  )
    return null;
  const exponent = EXPONENTS[currency]!;
  return { currency, exponent, minor, major: minor / 10 ** exponent };
}

export const formatBookingSnapshotMoney = (
  minor: unknown,
  currency: unknown,
): string => {
  const snapshot = bookingSnapshotMoney(minor, currency);
  if (!snapshot) return 'Amount unavailable';
  return (
    snapshot.currency +
    ' ' +
    snapshot.major.toLocaleString('en-IN', {
      minimumFractionDigits: snapshot.exponent,
      maximumFractionDigits: snapshot.exponent,
    })
  );
};

/** Navigate with the saved source identity, never a guessed nominal amount. */
export function bookingExpenseDraftParams(minor: unknown, currency: unknown) {
  const snapshot = bookingSnapshotMoney(minor, currency);
  return snapshot
    ? {
        bookingDraft: 'true',
        bookingCurrency: snapshot.currency,
        bookingAmountMinor: String(snapshot.minor),
      }
    : { bookingDraft: 'true' };
}

export function bookingExpenseDraftFromParams(
  minor: unknown,
  currency: unknown,
) {
  if (typeof minor !== 'string' || !/^(0|[1-9][0-9]*)$/.test(minor))
    return null;
  return bookingSnapshotMoney(Number(minor), currency);
}

/** A booking is not a paid expense. Only prefill its known positive major
 * amount when a real selected stop has the exact saved denomination. */
export function bookingExpenseDraftAmount(
  snapshot: BookingSnapshotMoney | null,
  stopCurrency: unknown,
): string {
  if (!snapshot || snapshot.major <= 0 || snapshot.currency !== stopCurrency)
    return '';
  return snapshot.major.toFixed(snapshot.exponent);
}

export function visibleBookingTrips(data: any): any[] {
  const trips = Array.isArray(data?.pages)
    ? data.pages.flatMap((page: any) =>
        Array.isArray(page?.trips) ? page.trips : [],
      )
    : Array.isArray(data?.trips)
      ? data.trips
      : Array.isArray(data)
        ? data
        : [];
  const seen = new Set<string>();
  return trips.filter((trip: any) => {
    const id = trip?._id || trip?.id;
    if (
      !trip ||
      trip.isArchived ||
      typeof id !== 'string' ||
      !id.trim() ||
      seen.has(id)
    )
      return false;
    seen.add(id);
    return true;
  });
}
