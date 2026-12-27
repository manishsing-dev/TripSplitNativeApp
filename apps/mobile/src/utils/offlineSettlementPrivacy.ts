import type { LocalSettlement } from '../db/database.interface';

/** Offline estimates cannot initiate a payment. Store no actionable link at
 * all (including a legitimate participant's link); interactive checkout uses
 * a fresh authorized live endpoint. Keep all non-link ledger fields intact. */
export function stripOfflineSettlementLinks<T>(transactions: T[]): T[] {
  if (!Array.isArray(transactions))
    throw new Error('Invalid offline settlement transactions');
  return transactions.map(transaction => {
    if (
      !transaction ||
      typeof transaction !== 'object' ||
      Array.isArray(transaction)
    )
      throw new Error('Invalid offline settlement transaction');
    const { upiDeepLink: _privateLink, ...safe } = transaction as Record<
      string,
      unknown
    >;
    return safe as T;
  });
}

export function sanitizeOfflineSettlementRecord(
  record: LocalSettlement,
): LocalSettlement {
  if (typeof record.transactionsJson !== 'string')
    throw new Error('Invalid offline settlement transactions');
  const parsed = JSON.parse(record.transactionsJson);
  return {
    ...record,
    transactionsJson: JSON.stringify(stripOfflineSettlementLinks(parsed)),
  };
}
