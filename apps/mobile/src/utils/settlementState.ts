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
