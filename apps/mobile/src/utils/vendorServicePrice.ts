import {
  bookingSnapshotMoney,
  serverCurrencyExponent,
} from './bookingSnapshotMoney';
import type { BusinessService } from '../types/local.types';

/** Parse explicitly entered major units using the known saved server exponent.
 * No coercion of blank, scientific notation, excess decimals or negative values. */
export function parseVendorServiceMinor(
  raw: unknown,
  currency: unknown,
): number | null {
  const exponent = serverCurrencyExponent(currency);
  if (typeof raw !== 'string' || exponent === null) return null;
  const text = raw.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match || (match[2]?.length ?? 0) > exponent) return null;
  const digits = match[1] + (match[2] ?? '').padEnd(exponent, '0');
  const minor = Number(digits);
  return Number.isSafeInteger(minor) && minor <= 2_147_483_647 ? minor : null;
}

export function savedVendorServicePrice(
  service:
    | Partial<
        Pick<BusinessService, 'basePriceMinor' | 'priceMinor' | 'currency'>
      >
    | undefined,
) {
  if (
    !service ||
    (service.basePriceMinor != null &&
      service.priceMinor != null &&
      service.basePriceMinor !== service.priceMinor)
  )
    return null;
  return bookingSnapshotMoney(
    service.basePriceMinor ?? service.priceMinor,
    service.currency,
  );
}

export function vendorServicePriceInput(
  service: Parameters<typeof savedVendorServicePrice>[0],
): string {
  const saved = savedVendorServicePrice(service);
  return saved ? saved.major.toFixed(saved.exponent) : '';
}

/** Changed actual amount only; unknown legacy price stays unmodified. */
export function reviewVendorPriceUpdate(
  original: ReturnType<typeof savedVendorServicePrice>,
  raw: string,
): { valid: boolean; basePriceMinor?: number } {
  if (!original) return { valid: raw.trim() === '' };
  const minor = parseVendorServiceMinor(raw, original.currency);
  if (minor === null) return { valid: false };
  return minor === original.minor
    ? { valid: true }
    : { valid: true, basePriceMinor: minor };
}

export function verifyDraftVendorPrice(draft: {
  price: string;
  currency?: string;
  priceMinor?: number;
}): boolean {
  const parsed = parseVendorServiceMinor(draft.price, draft.currency);
  return parsed !== null && parsed === draft.priceMinor;
}
