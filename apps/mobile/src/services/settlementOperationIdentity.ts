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
