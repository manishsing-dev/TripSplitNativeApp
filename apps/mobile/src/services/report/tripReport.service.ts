import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { buildTripCompletionReport } from '../../utils/tripCompletionReport';
import { getSessionEpoch, getSyncAccountId } from '../../db/sessionEpoch';
import { useAuthStore } from '../../stores/auth.store';
import { useRegionStore } from '../../stores/region.store';
import type { ITrip } from '../../types/trip.types';
import type { ISettlement } from '../../types/settlement.types';
import apiClient, { type ApiResponse } from '../api/client';

/** A share action always re-reads the scoped server trip, membership and
 * read-only ledgers. Offline previews and account/region transitions cannot
 * produce or share a previously authorized document. */
export async function loadTripCompletionReport(
  tripId: string,
  active = () => true,
) {
  const epoch = getSessionEpoch(),
    account = getSyncAccountId(),
    region = useRegionStore.getState().regionCode;
  const current = () =>
    Boolean(
      active() &&
      account &&
      account === getSyncAccountId() &&
      epoch === getSessionEpoch() &&
      region === useRegionStore.getState().regionCode &&
      useAuthStore.getState().isAuthenticated,
    );
  if (
    !current() ||
    typeof tripId !== 'string' ||
    !tripId ||
    tripId !== tripId.trim()
  )
    throw Error('Report scope unavailable');
  const scoped = encodeURIComponent(tripId);
  const fresh = {
    _skipEtagCache: true,
    headers: { 'Cache-Control': 'no-store' },
  } as any;
  const [tripResult, settlementResult, sharedResult] = await Promise.all([
    apiClient.get<ApiResponse<{ trip: ITrip }>>(`/trips/${scoped}`, fresh),
    apiClient
      .get<ApiResponse<{ settlement: ISettlement; summary: any }>>(
        `/settlements/trip/${scoped}`,
        fresh,
      )
      .catch(() => null),
    apiClient
      .get<ApiResponse<{ reconciliation: unknown }>>(
        `/trips/${scoped}/spend-reconciliation`,
        fresh,
      )
      .catch(() => null),
  ]);
  const trip = tripResult.success === true ? tripResult.data?.trip : null;
  const auth = useAuthStore.getState().user;
  if (
    !current() ||
    !trip ||
    trip._id !== tripId ||
    !trip.members?.some(
      member =>
        member.isActive === true &&
        [auth?._id, auth?.firebaseUid, (auth as any)?.id].includes(
          member.userId,
        ),
    )
  )
    throw Error('Current trip membership could not be verified');
  const report = buildTripCompletionReport(
    trip,
    settlementResult?.success === true &&
      settlementResult.data?.summary?.isStale !== true
      ? settlementResult.data?.settlement
      : null,
    sharedResult?.success === true ? sharedResult.data?.reconciliation : null,
  );
  if (!current()) throw Error('Report scope changed');
  return { ...report, current };
}

/** Compatibility wrapper: ignore caller-provided cached analytics/summary and
 * load a fresh, authorized report. No external image/font requests. */
export async function generateTripReport(
  trip: any,
  _summary: any,
  _analytics: any,
): Promise<string> {
  const { html, current } = await loadTripCompletionReport(trip?._id);
  if (!current()) throw Error('Report scope changed');
  const { uri } = await Print.printToFileAsync({
    html,
    width: 595,
    height: 842,
  });
  if (!current()) throw Error('Report scope changed');
  if (await Sharing.isAvailableAsync()) {
    if (!current()) throw Error('Report scope changed');
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: 'Share Trip Report',
      UTI: 'com.adobe.pdf',
    });
  }
  return uri;
}
