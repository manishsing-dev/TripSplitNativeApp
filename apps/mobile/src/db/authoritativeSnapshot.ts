import type * as SQLite from 'expo-sqlite';
import type {
  LocalExpense,
  LocalSplit,
  LocalTrip,
  LocalTripMember,
} from './database.interface';
import { revokedTripError, tripRevocationKey } from './tripRevocation';

export type SnapshotDb = Pick<
  SQLite.SQLiteDatabase,
  'getFirstAsync' | 'getAllAsync' | 'runAsync' | 'execAsync'
>;
export type AuthoritativeSnapshotResult = 'applied' | 'protected';
const dirty = (status: unknown) => status !== 'SYNCED';
const amount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const cleanChild = (value: unknown): value is string =>
  typeof value === 'string' && value.trim() === value && value.length > 0;

// These guards run inside the same SQLite write transaction as the checked
// parent and its complete child replacement. They never infer a tombstone
// or act on draft data. Any SQL/validation failure rolls the entire row back.
async function assertNotRevoked(db: SnapshotDb, tripId: string) {
  if (
    await db.getFirstAsync(
      'SELECT 1 FROM sync_metadata WHERE key = ? AND value <> ? LIMIT 1',
      [tripRevocationKey(tripId), ''],
    )
  )
    throw revokedTripError();
}
export async function mayApplyTripSnapshot(
  db: SnapshotDb,
  trip: LocalTrip,
  members: LocalTripMember[],
  guard: () => void,
) {
  guard();
  if (
    !cleanChild(trip.id) ||
    trip.syncStatus !== 'SYNCED' ||
    !Array.isArray(members) ||
    !members.length ||
    new Set(members.map(m => m.userId)).size !== members.length ||
    members.some(
      m =>
        m.tripId !== trip.id ||
        !cleanChild(m.userId) ||
        typeof m.displayName !== 'string' ||
        !['owner', 'admin', 'member', 'viewer'].includes(m.role) ||
        typeof m.isActive !== 'boolean' ||
        !amount(m.totalPaidMinor) ||
        !amount(m.totalOwesMinor),
    ) ||
    !members.some(m => m.isActive)
  )
    throw new Error('Authoritative trip member snapshot unavailable');
  await assertNotRevoked(db, trip.id);
  guard();
  const existing = await db.getFirstAsync<{ syncStatus: string }>(
    'SELECT sync_status AS syncStatus FROM trips WHERE id = ?',
    [trip.id],
  );
  guard();
  if (existing && dirty(existing.syncStatus)) return false;
  // Member rollups may reflect pending local expenses/settlements/stop edits.
  // A queue receipt or dirty child protects the entire parent's current cache.
  const child = await db.getFirstAsync(
    'SELECT 1 FROM expenses WHERE trip_id = ? AND sync_status <> ? LIMIT 1',
    [trip.id, 'SYNCED'],
  );
  guard();
  if (child) return false;
  const pending = await db.getFirstAsync(
    "SELECT 1 FROM sync_queue WHERE (parent_id = ? OR (entity_type = 'trip' AND entity_id = ?)) AND status IN ('PENDING','SYNCING','FAILED','CONFLICT') LIMIT 1",
    [trip.id, trip.id],
  );
  guard();
  return !pending;
}
export async function mayApplyExpenseSnapshot(
  db: SnapshotDb,
  expense: LocalExpense,
  splits: LocalSplit[],
  guard: () => void,
) {
  guard();
  if (
    !cleanChild(expense.id) ||
    !cleanChild(expense.tripId) ||
    expense.syncStatus !== 'SYNCED' ||
    !Array.isArray(splits) ||
    new Set(splits.map(s => s.userId)).size !== splits.length ||
    splits.some(
      s =>
        s.expenseId !== expense.id ||
        !cleanChild(s.userId) ||
        !cleanChild(s.id) ||
        typeof s.displayName !== 'string' ||
        typeof s.isPaid !== 'boolean' ||
        !amount(s.amountMinor) ||
        !amount(s.amountBaseMinor),
    )
  )
    throw new Error('Authoritative expense split snapshot unavailable');
  if (
    !amount(expense.amountMinor) ||
    !amount(expense.amountBaseMinor) ||
    splits.reduce((sum, s) => sum + BigInt(s.amountMinor), 0n) !==
      BigInt(expense.amountMinor) ||
    splits.reduce((sum, s) => sum + BigInt(s.amountBaseMinor), 0n) !==
      BigInt(expense.amountBaseMinor)
  )
    throw new Error('Authoritative expense split totals unavailable');
  await assertNotRevoked(db, expense.tripId);
  guard();
  const existing = await db.getFirstAsync<{
    syncStatus: string;
    tripId: string;
  }>(
    'SELECT sync_status AS syncStatus,trip_id AS tripId FROM expenses WHERE id = ?',
    [expense.id],
  );
  guard();
  if (
    existing &&
    (dirty(existing.syncStatus) || existing.tripId !== expense.tripId)
  )
    return false;
  const parent = await db.getFirstAsync<{ syncStatus: string }>(
    'SELECT sync_status AS syncStatus FROM trips WHERE id = ?',
    [expense.tripId],
  );
  guard();
  if (parent && dirty(parent.syncStatus)) return false;
  const pending = await db.getFirstAsync(
    "SELECT 1 FROM sync_queue WHERE ((entity_type = 'expense' AND (entity_id = ? OR client_operation_id = ?)) OR (entity_type = 'trip' AND entity_id = ?) OR (entity_type = 'stop' AND parent_id = ?)) AND status IN ('PENDING','SYNCING','FAILED','CONFLICT') LIMIT 1",
    [expense.id, expense.clientOperationId, expense.tripId, expense.tripId],
  );
  guard();
  return !pending;
}
export async function replaceAuthoritativeMembers(
  db: SnapshotDb,
  tripId: string,
  members: LocalTripMember[],
  guard: () => void,
) {
  guard();
  await db.runAsync('DELETE FROM trip_members WHERE trip_id = ?', [tripId]);
  guard();
  for (const m of members) {
    await db.runAsync(
      'INSERT INTO trip_members (trip_id,user_id,display_name,photo_url,role,is_active,total_paid_minor,total_owes_minor) VALUES (?,?,?,?,?,?,?,?)',
      [
        tripId,
        m.userId,
        m.displayName,
        m.photoURL ?? '',
        m.role,
        m.isActive ? 1 : 0,
        m.totalPaidMinor,
        m.totalOwesMinor,
      ],
    );
    guard();
  }
}
export async function replaceAuthoritativeSplits(
  db: SnapshotDb,
  expenseId: string,
  splits: LocalSplit[],
  guard: () => void,
) {
  guard();
  // An explicitly complete empty list clears only this clean cached parent,
  // never an omitted, unknown or pending child's data.
  await db.runAsync('DELETE FROM expense_splits WHERE expense_id = ?', [
    expenseId,
  ]);
  guard();
  for (const s of splits) {
    await db.runAsync(
      'INSERT INTO expense_splits (id,expense_id,user_id,display_name,amount_minor,amount_base_minor,percentage,shares,is_paid) VALUES (?,?,?,?,?,?,?,?,?)',
      [
        s.id,
        expenseId,
        s.userId,
        s.displayName,
        s.amountMinor,
        s.amountBaseMinor,
        s.percentage ?? null,
        s.shares ?? null,
        s.isPaid ? 1 : 0,
      ],
    );
    guard();
  }
}
