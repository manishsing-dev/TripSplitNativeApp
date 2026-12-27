import {
  assertSessionEpoch,
  getSessionEpoch,
  hasSyncAccount,
} from '../db/sessionEpoch';
import { revokedTripError, tripRevocationKey } from '../db/tripRevocation';
import { exactMinorV1 } from '../utils/money/exactExpenseV1';

export type PaymentLinkReview = { currency: 'INR'; amountMinor: number };

export function reviewPaymentLinkTransaction(
  value: unknown,
): PaymentLinkReview | null {
  if (!value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  // Current server link route only permits pending/rejected INR payer rows.
  if (
    row.baseCurrency !== 'INR' ||
    !['pending', 'rejected'].includes(String(row.status)) ||
    typeof row.amountBase !== 'number'
  )
    return null;
  const amountMinor = exactMinorV1(row.amountBase, 2);
  return amountMinor ? { currency: 'INR', amountMinor } : null;
}

function validReview(review: unknown): review is PaymentLinkReview {
  if (!review || typeof review !== 'object') return false;
  const row = review as Record<string, unknown>;
  return (
    row.currency === 'INR' &&
    typeof row.amountMinor === 'number' &&
    Number.isSafeInteger(row.amountMinor) &&
    row.amountMinor > 0
  );
}

function matchesReviewedAmount(
  link: string,
  review: PaymentLinkReview,
): boolean {
  if (!validReview(review) || !/^upi:\/\/pay\?[^#\s]+$/i.test(link))
    return false;
  try {
    const values = new Map<string, string>();
    for (const field of link.slice(link.indexOf('?') + 1).split('&')) {
      const separator = field.indexOf('=');
      if (separator <= 0) return false;
      const name = decodeURIComponent(field.slice(0, separator));
      const value = decodeURIComponent(field.slice(separator + 1));
      if (values.has(name)) return false;
      values.set(name, value);
    }
    const amount = values.get('am');
    if (
      !/^[^@\s]+@[^@\s]+$/.test(values.get('pa') || '') ||
      values.get('cu') !== review.currency ||
      !amount ||
      !/^\d+\.\d{2}$/.test(amount)
    )
      return false;
    return exactMinorV1(Number(amount), 2) === review.amountMinor;
  } catch {
    return false;
  }
}

export function isCurrentPaymentHandoff(epoch: number): boolean {
  return hasSyncAccount() && epoch === getSessionEpoch();
}

/** A previously shown payment link is not authorization to open it after a
 * session change or revoked membership. Use the canonical trip ID. */
async function assertLiveHandoff(tripId: string, epoch: number) {
  assertSessionEpoch(epoch);
  if (!isCurrentPaymentHandoff(epoch))
    throw new Error('Payment session changed');
  const { getLocalDatabase } = require('../db') as typeof import('../db');
  const revoked = await getLocalDatabase().getSyncMetadata(
    tripRevocationKey(tripId),
  );
  assertSessionEpoch(epoch);
  if (revoked) throw revokedTripError();
}

export async function readLiveSettlementPaymentLink(
  tripId: string,
  transactionId: string,
  review: PaymentLinkReview,
  epoch = getSessionEpoch(),
  previouslyReviewed?: string,
): Promise<{ upiDeepLink: string }> {
  if (!validReview(review)) throw new Error('Payment review unavailable');
  await assertLiveHandoff(tripId, epoch);
  assertSessionEpoch(epoch);
  const { settlementsApi } =
    require('./api/settlements.api') as typeof import('./api/settlements.api');
  const response = await settlementsApi.getPaymentLink(tripId, transactionId);
  assertSessionEpoch(epoch);
  await assertLiveHandoff(tripId, epoch);
  assertSessionEpoch(epoch);
  const link =
    response?.success === true ? response.data?.upiDeepLink : undefined;
  if (typeof link !== 'string' || !matchesReviewedAmount(link, review))
    throw new Error('UPI payment link unavailable');
  // A different link may represent a changed recipient or amount. Never
  // silently open a different payment than the one the user just reviewed.
  if (previouslyReviewed !== undefined && previouslyReviewed !== link)
    throw new Error('Payment changed. Review the current settlement again.');
  return { upiDeepLink: link };
}
