import type { AxiosRequestConfig } from 'axios';

import {
  assertSessionEpoch,
  getSessionEpoch,
  hasSyncAccount,
} from '../db/sessionEpoch';
import {
  getTripRevocationRevision,
  notifyTripRevocation,
  revokedTripError,
  tripRevocationKey,
  withTripAccessLock,
} from '../db/tripRevocation';
import apiClient, {
  type ApiResponse,
  clearApiResponseCache,
} from './api/client';
import type { ITrip } from '../types/trip.types';
import {
  withSyncContinuationLock,
  clearTripSyncContinuations,
} from '../db/syncPullContinuation';
import { generateUUID } from '../utils/uuid';

function getLocalDatabase() {
  return (require('../db') as typeof import('../db')).getLocalDatabase();
}

function currentAccountIds(): Set<string> {
  // Lazy access avoids pulling Firebase into database initialization.
  const { useAuthStore } =
    require('../stores/auth.store') as typeof import('../stores/auth.store');
  const auth = useAuthStore.getState();
  if (!auth.isAuthenticated || !auth.user) return new Set();
  return new Set(
    [auth.user._id, auth.user.firebaseUid, (auth.user as any).id].filter(
      (id): id is string => typeof id === 'string' && !!id,
    ),
  );
}

async function findRevokedTripId(input: string, epoch: number) {
  const db = getLocalDatabase();
  const visited = new Set<string>();
  let id: string | null = input;
  while (id && !visited.has(id) && visited.size < 10) {
    visited.add(id);
    const marker = await db.getSyncMetadata(tripRevocationKey(id));
    assertSessionEpoch(epoch);
    if (marker) return { id, marker };
    id = await db.getSyncMetadata(`remapped_trip_${id}`);
    assertSessionEpoch(epoch);
  }
  return null;
}

/**
 * Called only by a direct trip-detail query after the durable offline access
 * barrier denied it. Normal sync, list, invite-preview and cached payloads
 * cannot invoke this transition. The server GET route has requireMember.
 */
export async function reauthorizeRevokedTrip(
  tripId: string,
  epoch = getSessionEpoch(),
): Promise<ITrip | null> {
  assertSessionEpoch(epoch);
  if (!hasSyncAccount()) return null;
  const account = currentAccountIds();
  if (!account.size) return null;
  const target = await findRevokedTripId(tripId, epoch);
  if (!target) return null;
  const revision = getTripRevocationRevision();
  const config: AxiosRequestConfig & { _skipEtagCache: boolean } = {
    _skipEtagCache: true,
    headers: { 'Cache-Control': 'no-cache, no-store', Pragma: 'no-cache' },
    params: { _membership_check: generateUUID() },
    validateStatus: status => status === 200,
  };
  // The request starts strictly after the locally persisted revocation read.
  const response = await apiClient.getRaw<ApiResponse<{ trip: ITrip }>>(
    `/trips/${encodeURIComponent(target.id)}`,
    config,
  );
  assertSessionEpoch(epoch);
  const fresh = response.data?.data?.trip;
  const member = fresh?.members?.find(
    m =>
      m.isActive === true &&
      account.has(m.userId) &&
      typeof m.joinedAt === 'string' &&
      Number.isFinite(Date.parse(m.joinedAt)),
  );
  if (
    response.status !== 200 ||
    response.data?.success !== true ||
    fresh?._id !== target.id ||
    !member
  )
    throw revokedTripError();

  return withTripAccessLock(epoch, target.id, async () =>
    withSyncContinuationLock(epoch, async () => {
      assertSessionEpoch(epoch);
      const db = getLocalDatabase();
      const marker = await db.getSyncMetadata(tripRevocationKey(target.id));
      assertSessionEpoch(epoch);
      const latestIds = currentAccountIds();
      if (
        revision !== getTripRevocationRevision() ||
        marker !== target.marker ||
        latestIds.size !== account.size ||
        [...account].some(id => !latestIds.has(id))
      )
        throw revokedTripError();
      // No local draft, conflict record, or queue entry is deleted or retried.
      // Only the account's access marker transitions, after fresh membership.
      await clearTripSyncContinuations(db, target.id, () =>
        assertSessionEpoch(epoch),
      );
      assertSessionEpoch(epoch);
      // A newly authorized member may need historical children that predate
      // the previous scoped cursor. Reset it before lifting the durable barrier.
      await db.setSyncMetadata(`last_sync_timestamp_trip_${target.id}`, '');
      assertSessionEpoch(epoch);
      await db.setSyncMetadata(tripRevocationKey(target.id), '');
      assertSessionEpoch(epoch);
      notifyTripRevocation();
      clearApiResponseCache();
      return fresh;
    }),
  );
}
