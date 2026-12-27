import { serverCurrencyExponent } from './bookingSnapshotMoney';
import { exactMinorV1 } from './money/exactExpenseV1';
/** Confirmed rows retain their historical amount. Initiated is still unpaid
 * until receipt is confirmed; partial confirmations return a pending residual. */
export function isOutstandingSettlement(transaction: {
  status?: string;
}): boolean {
  // A local draft may not have a server status yet; only confirmed is terminal.
  return transaction.status !== 'confirmed';
}

export function canRevertSettlement(status?: string): boolean {
  return status === 'initiated' || status === 'disputed';
}

const settlementStatuses = new Set([
  'pending',
  'initiated',
  'confirmed',
  'disputed',
  'rejected',
]);

export function settlementIdentity(value: unknown): string | null {
  if (typeof value === 'string' && value.trim() === value && value.length > 0)
    return value;
  if (!value || typeof value !== 'object') return null;
  const p = value as Record<string, unknown>;
  for (const id of [p._id, p.id, p.userId, p.firebaseUid, p.uid]) {
    if (typeof id === 'string' && id.trim() === id && id.length > 0) return id;
  }
  return null;
}

/** Names are display labels, never proof that a transfer belongs to the user. */
export function matchesSettlementParticipant(
  value: unknown,
  aliases: ReadonlySet<string>,
): boolean {
  if (typeof value === 'string') return aliases.has(value);
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  return [p._id, p.id, p.userId, p.firebaseUid, p.uid].some(
    id => typeof id === 'string' && aliases.has(id),
  );
}

/** Authoritative backend snapshots explicitly identify the trip and stale state.
 * Reject malformed rows rather than interpreting them as zero or actionable claims. */
export function isVerifiedSettlementSnapshot(
  settlement: any,
  tripId: string,
): boolean {
  if (
    !settlement ||
    settlementIdentity(settlement.tripId) !== tripId ||
    settlement.isStale !== false ||
    typeof settlement.baseCurrency !== 'string' ||
    !/^[A-Za-z]{3}$/.test(settlement.baseCurrency) ||
    !Array.isArray(settlement.transactions)
  )
    return false;
  const ids = new Set<string>();
  return settlement.transactions.every((t: any) => {
    const id = typeof t?._id === 'string' ? settlementIdentity(t._id) : null;
    const from =
      typeof t?.from === 'string' ? settlementIdentity(t.from) : null;
    const to = typeof t?.to === 'string' ? settlementIdentity(t.to) : null;
    const valid =
      id &&
      !ids.has(id) &&
      from &&
      to &&
      from !== to &&
      settlementStatuses.has(t?.status) &&
      typeof t.amountBase === 'number' &&
      Number.isFinite(t.amountBase) &&
      t.amountBase >= 0 &&
      typeof t.baseCurrency === 'string' &&
      t.baseCurrency.toUpperCase() === settlement.baseCurrency.toUpperCase();
    if (valid) ids.add(id);
    return !!valid;
  });
}

export interface SettlementRevertReview {
  claimId: string | null;
  version: number;
}

/** No omitted claim or version may be guessed, even on old cached clients. */
export function settlementRevertReview(
  value: unknown,
): SettlementRevertReview | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  if (
    !Object.prototype.hasOwnProperty.call(record, 'claimId') ||
    !(
      record.claimId === null ||
      (typeof record.claimId === 'string' &&
        /^[a-zA-Z0-9_-]{1,110}$/.test(record.claimId))
    ) ||
    typeof record.version !== 'number' ||
    !Number.isSafeInteger(record.version) ||
    record.version < 1
  )
    return null;
  return { claimId: record.claimId, version: record.version };
}

export function reviewedRevertTransaction(
  value: unknown,
): SettlementRevertReview | null {
  if (!value || typeof value !== 'object') return null;
  const status = (value as any).status;
  return typeof status === 'string' && canRevertSettlement(status)
    ? settlementRevertReview(value)
    : null;
}

/** Only the current payer can withdraw a reported claim; either exact
 * participant may clear a dispute only when its claim ID is explicitly null. */
export function reviewedActorRevertTransaction(
  value: unknown,
  aliases: ReadonlySet<string>,
): SettlementRevertReview | null {
  const review = reviewedRevertTransaction(value);
  if (!review || !value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  if (
    typeof row.from !== 'string' ||
    typeof row.to !== 'string' ||
    row.from === row.to
  )
    return null;
  const payer = aliases.has(row.from);
  const recipient = aliases.has(row.to);
  if (!payer && !recipient) return null;
  if (review.claimId !== null && !/^claim_[A-Za-z0-9_-]+$/.test(review.claimId))
    return null;
  if (row.status === 'disputed' && review.claimId === null) return review;
  return payer ? review : null;
}

export interface SettlementPayerReview extends SettlementRevertReview {
  currency: string;
  balance: number;
}

export function settlementPayerReview(
  value: unknown,
): SettlementPayerReview | null {
  const identity = settlementRevertReview(value);
  if (!identity || !value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const exponent = serverCurrencyExponent(row.currency);
  if (
    exponent === null ||
    typeof row.balance !== 'number' ||
    !exactMinorV1(row.balance, exponent)
  )
    return null;
  return {
    ...identity,
    currency: row.currency as string,
    balance: row.balance,
  };
}

/** The payer screen reviews an exact outstanding transaction, never a name
 * match or a legacy response without explicit claim/version/currency. */
export function reviewedPayerTransaction(value: unknown) {
  const review = settlementRevertReview(value);
  if (!review || !value || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const id = row._id || row.id;
  const from = settlementIdentity(row.from);
  const to = settlementIdentity(row.to);
  const exponent = serverCurrencyExponent(row.baseCurrency);
  if (
    typeof id !== 'string' ||
    !id ||
    !from ||
    !to ||
    !['pending', 'rejected'].includes(String(row.status)) ||
    (row.status === 'pending' && review.claimId !== null) ||
    exponent === null ||
    typeof row.amountBase !== 'number'
  )
    return null;
  const balanceMinor = exactMinorV1(row.amountBase, exponent);
  if (!balanceMinor) return null;
  return {
    id,
    from,
    to,
    review: {
      ...review,
      currency: row.baseCurrency as string,
      balance: row.amountBase,
    },
    balance: row.amountBase,
    currency: row.baseCurrency as string,
    exponent,
  };
}

export function verifiedPayerAcknowledgement(
  transaction: unknown,
  transactionId: string,
  reviewed: SettlementPayerReview,
  partialAmount?: number,
): boolean {
  const actual = settlementRevertReview(transaction);
  if (!actual || !transaction || typeof transaction !== 'object') return false;
  const row = transaction as Record<string, unknown>;
  if (
    (row._id || row.id) !== transactionId ||
    row.status !== 'initiated' ||
    !actual.claimId ||
    !actual.claimId.startsWith('claim_') ||
    actual.claimId === reviewed.claimId ||
    actual.version !== reviewed.version + 1 ||
    row.baseCurrency !== reviewed.currency ||
    row.amountBase !== reviewed.balance
  )
    return false;
  {
    const claimed = row.claimedAmountBase;
    if (
      typeof claimed !== 'number' ||
      !Number.isFinite(claimed) ||
      claimed <= 0
    )
      return false;
    if (
      partialAmount !== undefined
        ? claimed !== partialAmount
        : claimed !== reviewed.balance
    )
      return false;
  }
  return true;
}
