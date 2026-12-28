import { useSyncExternalStore } from 'react';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import { useRegionStore } from '../stores/region.store';
import { reviewInboxRow } from '../utils/collaborationInbox';

export const currentCollaborationScope = () => ({
  userId: getSyncAccountId() || 'anon',
  region: useRegionStore.getState().regionCode,
  regionRevision: useRegionStore.getState().regionRevision ?? 0,
  revision: getSessionEpoch(),
});
export const captureInvitationReview = (row: unknown) =>
  reviewInboxRow(row, currentCollaborationScope());
export function useCollaborationScope() {
  const revision = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const region = useRegionStore(state => state.regionCode);
  const regionRevision = useRegionStore(state => state.regionRevision) ?? 0;
  return {
    userId: getSyncAccountId() || 'anon',
    region,
    revision,
    regionRevision,
  };
}
