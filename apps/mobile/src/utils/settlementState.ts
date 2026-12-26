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
