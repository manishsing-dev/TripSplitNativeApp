import type { ILocalDatabase } from './database.interface';
import { withTripAccessLock } from './tripRevocation';

// Per-account DB metadata. Scope IDs cannot collide with the global key.
export const syncPullContinuationKey = (tripId?: string) =>
  tripId
    ? `sync_pull_continuation_v1:trip:${tripId}`
    : 'sync_pull_continuation_v1:global';

// Backend tokens are signed opaque strings, never interpreted by the app.
// Bound the local history for malformed or cyclic traversals (4096 pages).
export const MAX_SYNC_CURSOR_HISTORY = 4096;
export const validSyncCursor = (v: unknown): v is string =>
  typeof v === 'string' && v.length > 0 && v.length <= 2048 && v.trim() === v;
export const validSyncTimestamp = (v: unknown): v is string =>
  typeof v === 'string' &&
  Number.isFinite(Date.parse(v)) &&
  new Date(Date.parse(v)).toISOString() === v;

export interface SyncPullContinuation {
  version: 1;
  scopeTripId: string | null;
  originalSince: string;
  fixedUpper: string;
  nextCursor: string;
  seenCursors: string[];
}

export function readSyncPullContinuation(
  raw: string | null,
  tripId: string | undefined,
  originalSince: string,
): SyncPullContinuation | null {
  if (!raw || raw.length > MAX_SYNC_CURSOR_HISTORY * 4100 + 8192) return null;
  try {
    const c = JSON.parse(raw) as Partial<SyncPullContinuation>;
    if (
      c.version !== 1 ||
      c.scopeTripId !== (tripId ?? null) ||
      c.originalSince !== originalSince ||
      !validSyncTimestamp(c.originalSince) ||
      !validSyncTimestamp(c.fixedUpper) ||
      c.fixedUpper < c.originalSince ||
      !validSyncCursor(c.nextCursor) ||
      !Array.isArray(c.seenCursors) ||
      c.seenCursors.length < 1 ||
      c.seenCursors.length > MAX_SYNC_CURSOR_HISTORY ||
      c.seenCursors.some(token => !validSyncCursor(token)) ||
      new Set(c.seenCursors).size !== c.seenCursors.length ||
      c.seenCursors.at(-1) !== c.nextCursor
    )
      return null;
    return c as SyncPullContinuation;
  } catch {
    return null;
  }
}

// Serialize continuation/checkpoint writes against durable membership changes.
// Every caller taking both locks takes the trip lock first.
const continuationLockId = '$sync-pull-continuation$';
export const withSyncContinuationLock = <T>(
  epoch: number,
  fn: () => Promise<T>,
) => withTripAccessLock(epoch, continuationLockId, fn);

/** Called while holding continuation lock, BEFORE changing a durable access marker. */
export async function clearTripSyncContinuations(
  db: Pick<ILocalDatabase, 'getSyncMetadata' | 'setSyncMetadata'>,
  tripId: string,
  assertCurrent: () => void,
) {
  for (const key of [
    syncPullContinuationKey(),
    syncPullContinuationKey(tripId),
  ]) {
    const saved = await db.getSyncMetadata(key);
    assertCurrent();
    if (saved) {
      await db.setSyncMetadata(key, '');
      assertCurrent();
    }
  }
}
