import {
  assertSessionEpoch,
  getSessionEpoch,
  hasSyncAccount,
} from '../db/sessionEpoch';
import { withTripAccessLock } from '../db/tripRevocation';
import { generateUUID } from '../utils/uuid';
import { settlementBodyFingerprint } from '../utils/settlementBodyFingerprint';

export const isSettlementOperationId = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i.test(
    value,
  );

export const settlementReviewError = () =>
  Object.assign(
    new Error('Refresh and review the current payment claim before retrying.'),
    { statusCode: 422, code: 'SETTLEMENT_REVIEW_REQUIRED' },
  );

/**
 * Financial HTTP routes require v4 UUIDs, NOT human-readable claim keys.
 * Persist a random operation receipt before dispatch; restart and uncertain
 * retry of the exact reviewed URL/body reuses it. Different body/action/claim
 * or version gets a different binding. The account-scoped DB is the account
 * boundary; only an opaque digest and UUID are stored, not notes or reasons.
 */
export async function reviewedSettlementOperationId(
  route: string,
  body: Record<string, unknown>,
  provided?: string,
  epoch = getSessionEpoch(),
): Promise<string> {
  assertSessionEpoch(epoch);
  if (!hasSyncAccount()) throw settlementReviewError();
  if (provided !== undefined) {
    if (!isSettlementOperationId(provided)) throw settlementReviewError();
    return provided;
  }
  const digest = settlementBodyFingerprint(JSON.stringify([route, body]));
  const key = `settlement_review_op_v1:${digest}`;
  return withTripAccessLock(epoch, key, async () => {
    assertSessionEpoch(epoch);
    const { getLocalDatabase } = require('../db') as typeof import('../db');
    const db = getLocalDatabase();
    const prior = await db.getSyncMetadata(key);
    assertSessionEpoch(epoch);
    if (prior) {
      // Unknown/corrupted receipt may represent an already committed action.
      // Never silently assign a replacement key to an uncertain reviewed body.
      if (!isSettlementOperationId(prior)) throw settlementReviewError();
      return prior;
    }
    const generated = generateUUID();
    if (!isSettlementOperationId(generated)) throw settlementReviewError();
    await db.setSyncMetadata(key, generated);
    assertSessionEpoch(epoch);
    return generated;
  });
}

type PayerReview = {
  version: number;
  claimId: string | null;
  currency: string;
  balance: number;
};
type PayerReceipt = {
  fingerprint: string;
  operationId: string;
  partialAmount: number | null;
  currency: string;
  balance: number;
};

function payerReviewKey(
  route: string,
  transactionId: string,
  review: PayerReview,
) {
  return (
    'settlement_payer_receipt_v1:' +
    settlementBodyFingerprint(
      JSON.stringify([route, transactionId, review.version, review.claimId]),
    )
  );
}

function parsePayerReceipt(raw: string): PayerReceipt {
  try {
    const record = JSON.parse(raw);
    if (
      !record ||
      !isSettlementOperationId(record.operationId) ||
      typeof record.fingerprint !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(record.fingerprint) ||
      typeof record.currency !== 'string' ||
      typeof record.balance !== 'number' ||
      !Number.isFinite(record.balance) ||
      record.balance <= 0 ||
      !(
        record.partialAmount === null ||
        (typeof record.partialAmount === 'number' &&
          Number.isFinite(record.partialAmount) &&
          record.partialAmount > 0)
      )
    )
      throw settlementReviewError();
    return record;
  } catch {
    throw settlementReviewError();
  }
}

/** A newly reviewed version is a new action; a different amount or body on
 * the same possibly-dispatched version must not generate a fresh receipt. */
export async function reviewedPayerOperationId(
  route: string,
  transactionId: string,
  review: PayerReview,
  body: Record<string, unknown>,
  partialAmount?: number,
  provided?: string,
  epoch = getSessionEpoch(),
): Promise<string> {
  assertSessionEpoch(epoch);
  if (
    !hasSyncAccount() ||
    (provided !== undefined && !isSettlementOperationId(provided))
  )
    throw settlementReviewError();
  const key = payerReviewKey(route, transactionId, review);
  const fingerprint = settlementBodyFingerprint(JSON.stringify([route, body]));
  return withTripAccessLock(epoch, key, async () => {
    assertSessionEpoch(epoch);
    const { getLocalDatabase } = require('../db') as typeof import('../db');
    const db = getLocalDatabase();
    const existing = await db.getSyncMetadata(key);
    assertSessionEpoch(epoch);
    if (existing) {
      const receipt = parsePayerReceipt(existing);
      if (
        receipt.fingerprint !== fingerprint ||
        receipt.currency !== review.currency ||
        receipt.balance !== review.balance ||
        receipt.partialAmount !== (partialAmount ?? null) ||
        (provided !== undefined && provided !== receipt.operationId)
      )
        throw settlementReviewError();
      return receipt.operationId;
    }
    const operationId = provided ?? generateUUID();
    if (!isSettlementOperationId(operationId)) throw settlementReviewError();
    await db.setSyncMetadata(
      key,
      JSON.stringify({
        fingerprint,
        operationId,
        partialAmount: partialAmount ?? null,
        currency: review.currency,
        balance: review.balance,
      }),
    );
    assertSessionEpoch(epoch);
    return operationId;
  });
}

export async function readReviewedPayerReceipt(
  route: string,
  transactionId: string,
  review: PayerReview,
  epoch = getSessionEpoch(),
): Promise<{ partialAmount: number | null } | null> {
  assertSessionEpoch(epoch);
  if (!hasSyncAccount()) throw settlementReviewError();
  const key = payerReviewKey(route, transactionId, review);
  return withTripAccessLock(epoch, key, async () => {
    assertSessionEpoch(epoch);
    const { getLocalDatabase } = require('../db') as typeof import('../db');
    const raw = await getLocalDatabase().getSyncMetadata(key);
    assertSessionEpoch(epoch);
    if (!raw) return null;
    const receipt = parsePayerReceipt(raw);
    if (
      receipt.currency !== review.currency ||
      receipt.balance !== review.balance
    )
      throw settlementReviewError();
    return { partialAmount: receipt.partialAmount };
  });
}
