import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { verifiedSnapshotMinor } from '../utils/money/verifiedSnapshotMoney';

type SettlementTrip =
  | { kind: 'remote'; tripId: string }
  | { kind: 'local'; tripId: string; baseCurrency: string };

const serverHex = /^[a-f\d]{24}$/i;
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;

function cannotVerify(): never {
  throw Object.assign(
    new Error('Sync this trip before reviewing settlement balances.'),
    {
      code: 'SETTLEMENT_TRIP_UNVERIFIED',
      statusCode: 409,
    },
  );
}

/** A UUID can represent either a queued local create or an established server trip. */
export async function resolveSettlementTrip(
  input: string,
  epoch = getSessionEpoch(),
): Promise<SettlementTrip> {
  assertSessionEpoch(epoch);
  if (typeof input !== 'string' || !input) return cannotVerify();
  // Backend-generated canonical IDs remain 24-hex. Local creates use UUIDs.
  if (serverHex.test(input)) return { kind: 'remote', tripId: input };
  if (!uuid.test(input)) return cannotVerify();

  const { getLocalDatabase } = require('../db') as typeof import('../db');
  const db = getLocalDatabase();
  const mapped = await db.getCanonicalTripId(input);
  assertSessionEpoch(epoch);
  // Remaps are written only by successful server-create reconciliation.
  if (mapped && mapped !== input) {
    if (serverHex.test(mapped) || uuid.test(mapped))
      return { kind: 'remote', tripId: mapped };
    return cannotVerify();
  }

  const row = await db.getTripById(input);
  assertSessionEpoch(epoch);
  if (!row || row.id !== input) return cannotVerify();

  const pending = await db.getPendingSyncQueue(true);
  assertSessionEpoch(epoch);
  const hasLocalCreate = pending.some(
    op =>
      op.entityType === 'trip' &&
      op.entityId === input &&
      op.operationType === 'CREATE',
  );
  if (hasLocalCreate && row.syncStatus !== 'SYNCED') {
    const money = verifiedSnapshotMinor(0, row.baseCurrency);
    if (!money) return cannotVerify();
    return { kind: 'local', tripId: input, baseCurrency: money.currency };
  }
  // A plain UUID, or even an unverified local row, does not establish server
  // provenance. A synced matching server snapshot does.
  if (!hasLocalCreate && row.syncStatus === 'SYNCED' && row.rawJson) {
    try {
      const snapshot = JSON.parse(row.rawJson);
      if ((snapshot?._id || snapshot?.id) === input)
        return { kind: 'remote', tripId: input };
    } catch {
      // No trustworthy provenance.
    }
  }
  return cannotVerify();
}
