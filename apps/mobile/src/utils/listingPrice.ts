import type { Business, BusinessService } from '../types/local.types';
import {
  bookingSnapshotMoney,
  formatBookingSnapshotMoney,
  type BookingSnapshotMoney,
} from './bookingSnapshotMoney';

export type ListingPrice = BookingSnapshotMoney & {
  unit?: string;
  source: 'advertised' | 'service';
};
const validUnit = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? v.trim() : undefined;

/** Exact explicit service denomination. An absent price or conflicting legacy
 * amount is not a free service or a quotation in another currency. */
export function reviewServiceListingPrice(
  service:
    | Pick<
        BusinessService,
        'basePriceMinor' | 'priceMinor' | 'currency' | 'priceUnit'
      >
    | null
    | undefined,
): ListingPrice | null {
  if (!service) return null;
  if (
    service.basePriceMinor != null &&
    service.priceMinor != null &&
    service.basePriceMinor !== service.priceMinor
  )
    return null;
  const snapshot = bookingSnapshotMoney(
    service.basePriceMinor ?? service.priceMinor,
    service.currency,
  );
  return snapshot && snapshot.minor > 0
    ? { ...snapshot, unit: validUnit(service.priceUnit), source: 'service' }
    : null;
}

/** Never compute a nominal minimum of different currencies or uncertain rows.
 * An advertised business amount is usable only with explicit matching source
 * currency; if the service catalog is mixed/unknown, show per-service prices. */
export function reviewBusinessListingPrice(
  business:
    Pick<Business, 'priceMinor' | 'currency' | 'services'> | null | undefined,
): ListingPrice | null {
  if (!business) return null;
  const direct = bookingSnapshotMoney(business.priceMinor, business.currency);
  const advertised = direct && direct.minor > 0 ? direct : null;
  if (business.priceMinor != null && business.priceMinor !== 0 && !advertised)
    return null;
  const services = business.services ?? [];
  if (!services.length)
    return advertised ? { ...advertised, source: 'advertised' } : null;
  const prices = services.map(reviewServiceListingPrice);
  if (prices.some(p => !p)) return null;
  const verified = prices as ListingPrice[];
  const currency = verified[0].currency;
  if (verified.some(p => p.currency !== currency)) return null;
  if (advertised) {
    if (advertised.currency !== currency) return null;
    const matching = verified.find(p => p.minor === advertised.minor);
    const unit = verified.every(p => p.unit === verified[0].unit)
      ? matching?.unit
      : undefined;
    return { ...advertised, unit, source: 'advertised' };
  }
  // Comparing nominal per-unit rates of different units is not a minimum.
  const unit = verified[0].unit;
  if (verified.some(p => p.unit !== unit)) return null;
  return verified.reduce((best, p) => (p.minor < best.minor ? p : best));
}

export function formatListingPrice(price: ListingPrice | null): string {
  return price
    ? formatBookingSnapshotMoney(price.minor, price.currency)
    : 'Price unavailable';
}

/** Per-person estimate is a range if integer minor units do not split evenly.
 * No FX conversion or decimal truncation is performed. */
export function formatListingShare(
  price: ListingPrice | null,
  splitCount: number,
): string {
  if (!price || !Number.isSafeInteger(splitCount) || splitCount < 1)
    return 'Price unavailable';
  if (splitCount === 1) return formatListingPrice(price);
  const lower = Math.floor(price.minor / splitCount);
  const upper = Math.ceil(price.minor / splitCount);
  if (lower === upper) return formatBookingSnapshotMoney(lower, price.currency);
  return (
    formatBookingSnapshotMoney(lower, price.currency) +
    ' – ' +
    formatBookingSnapshotMoney(upper, price.currency)
  );
}

/** Sort prices only within a known currency group while preserving all
 * original cross-currency and unavailable-price positions. */
export function sortListingPricesWithinCurrency<T>(
  items: T[],
  priceOf: (value: T) => ListingPrice | null,
  ascending: boolean,
): T[] {
  const result = [...items];
  const groups = new Map<
    string,
    Array<{ value: T; index: number; minor: number }>
  >();
  items.forEach((value, index) => {
    const price = priceOf(value);
    if (!price) return;
    const group = groups.get(price.currency) ?? [];
    group.push({ value, index, minor: price.minor });
    groups.set(price.currency, group);
  });
  for (const group of groups.values()) {
    const sorted = [...group].sort(
      (a, b) =>
        (ascending ? a.minor - b.minor : b.minor - a.minor) ||
        a.index - b.index,
    );
    group.forEach((entry, i) => {
      result[entry.index] = sorted[i].value;
    });
  }
  return result;
}

export function verifiedListingPriceBucket(
  bucket: { minMinor?: number; maxMinor?: number } | undefined,
): bucket is { minMinor?: number; maxMinor?: number } {
  if (
    !bucket ||
    (bucket.minMinor === undefined && bucket.maxMinor === undefined)
  )
    return false;
  for (const n of [bucket.minMinor, bucket.maxMinor])
    if (n !== undefined && (!Number.isSafeInteger(n) || n < 0)) return false;
  return !(
    bucket.minMinor !== undefined &&
    bucket.maxMinor !== undefined &&
    bucket.minMinor > bucket.maxMinor
  );
}
export function listingPriceMatchesBucket(
  price: ListingPrice | null,
  currency: unknown,
  bucket: { minMinor?: number; maxMinor?: number } | undefined,
): boolean {
  if (
    !price ||
    price.currency !== currency ||
    !verifiedListingPriceBucket(bucket)
  )
    return false;
  return (
    (bucket.minMinor === undefined || price.minor >= bucket.minMinor) &&
    (bucket.maxMinor === undefined || price.minor <= bucket.maxMinor)
  );
}
