import type { BusinessOffer } from '../types/local.types';

export type OfferType = BusinessOffer['discountType'];
export type OfferDisplayState =
  'ACTIVE' | 'PAUSED' | 'SCHEDULED' | 'EXPIRED' | 'UNKNOWN';

export function validateOfferForm(
  title: string,
  type: OfferType,
  value: string,
) {
  const titleError =
    title.trim().length < 2 ? 'Enter at least two characters.' : undefined;
  const trimmed = value.trim();
  const amount = type === 'SPECIAL' ? undefined : Number(trimmed);
  let valueError: string | undefined;
  if (type !== 'SPECIAL') {
    if (
      !/^\d+(?:\.\d+)?$/.test(trimmed) ||
      amount === undefined ||
      !Number.isFinite(amount) ||
      amount <= 0
    ) {
      valueError =
        type === 'PERCENTAGE'
          ? 'Enter a percentage from 0.01 to 100.'
          : 'Enter a valid amount greater than 0.';
    } else if (type === 'PERCENTAGE' && amount > 100) {
      valueError = 'Discount percentage cannot exceed 100%.';
    } else if (
      type === 'PERCENTAGE' &&
      (amount < 0.01 || !/^\d+(?:\.\d{1,2})?$/.test(trimmed))
    ) {
      valueError = 'Use 0.01 to 100 with up to two decimal places.';
    }
  }
  return {
    titleError,
    valueError,
    amount: valueError ? undefined : amount,
    valid: !titleError && !valueError,
  };
}

/** Date windows are display-only; publication remains server authoritative. */
export function offerDisplayState(
  offer: Pick<BusinessOffer, 'status' | 'startAt' | 'endAt'>,
  now: number,
): OfferDisplayState {
  const status = String(offer.status).toLowerCase();
  const start = offer.startAt ? Date.parse(offer.startAt) : undefined;
  const end = offer.endAt ? Date.parse(offer.endAt) : undefined;
  if (
    (start !== undefined && !Number.isFinite(start)) ||
    (end !== undefined && !Number.isFinite(end)) ||
    (start !== undefined && end !== undefined && start >= end)
  )
    return 'UNKNOWN';
  if (status === 'expired' || (end !== undefined && end <= now))
    return 'EXPIRED';
  if (status === 'inactive') return 'PAUSED';
  if (status !== 'active') return 'UNKNOWN';
  return start !== undefined && start > now ? 'SCHEDULED' : 'ACTIVE';
}

export function offerDateLabel(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Date needs review';
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}
