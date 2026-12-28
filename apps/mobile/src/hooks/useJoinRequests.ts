import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { joinRequestsApi } from '../services/api/joinRequests.api';
import { showToast } from '../utils/toast';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from './useCollaborationScope';
import {
  assertDecisionReceipt,
  inboxId,
  readInboxRows,
  reviewInboxRow,
  sameInboxScope,
  verifyFreshInvitation,
  type InboxReview,
} from '../utils/collaborationInbox';

function useJoinRows(tripId?: string, enabled = true) {
  const scope = useCollaborationScope(),
    active =
      scope.userId !== 'anon' &&
      enabled &&
      (tripId === undefined || Boolean(inboxId(tripId)));
  const query = useQuery({
    queryKey:
      tripId === undefined
        ? ['admin-join-requests', scope]
        : ['trips', tripId, 'join-requests', scope],
    enabled: active,
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const result = await (tripId === undefined
        ? joinRequestsApi.getAllAdminPending()
        : joinRequestsApi.getPending(tripId));
      if (!sameInboxScope(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      return readInboxRows<any>(result, 'requests', scope, tripId);
    },
  });
  return {
    ...query,
    data:
      active &&
      sameInboxScope(scope, currentCollaborationScope()) &&
      query.isSuccess &&
      !query.isFetching
        ? query.data
        : undefined,
    isLoading: active && (query.isLoading || query.isFetching),
  };
}
export const useAdminJoinRequests = () => useJoinRows();
export const usePendingJoinRequests = (tripId: string, enabled = true) =>
  useJoinRows(tripId, enabled);
function useJoinDecision(tripId: string, action: 'approve' | 'reject') {
  const queryClient = useQueryClient(),
    scope = useCollaborationScope();
  return useMutation({
    mutationFn: async (input: string | InboxReview) => {
      const reviewedScope = typeof input === 'string' ? scope : input.scope;
      if (
        !sameInboxScope(reviewedScope, currentCollaborationScope()) ||
        !inboxId(tripId)
      )
        throw new Error('Account or region changed.');
      const id = typeof input === 'string' ? input : input.id;
      const response = await joinRequestsApi.getPending(tripId);
      if (!sameInboxScope(reviewedScope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      const rows = readInboxRows<any>(
        response,
        'requests',
        reviewedScope,
        tripId,
      );
      const row = rows.find(r => r._id === id),
        review =
          typeof input === 'string'
            ? reviewInboxRow(row, reviewedScope)
            : input;
      if (!review || review.tripId !== tripId)
        throw new Error('Join request no longer available.');
      const fresh = verifyFreshInvitation(
        row,
        review,
        currentCollaborationScope(),
      );
      const result = await joinRequestsApi[action](
        fresh.tripId,
        fresh.id,
        fresh.updatedAt,
      );
      if (!sameInboxScope(reviewedScope, currentCollaborationScope()))
        throw new Error(
          'Account or region changed. Review the original request before retrying.',
        );
      assertDecisionReceipt(result, action === 'approve' ? tripId : undefined);
      return result;
    },
    onSuccess: () => {
      for (const key of [
        'trips',
        'admin-join-requests',
        'notifications',
        'dashboard',
      ])
        queryClient.invalidateQueries({ queryKey: [key] });
      if (action === 'approve')
        showToast.success('Request Approved', 'Member has joined the trip.');
      else showToast.info('Request Declined');
    },
    onError: error => {
      showToast.fromError(error, 'Could not confirm join request');
      queryClient.invalidateQueries({ queryKey: ['admin-join-requests'] });
      queryClient.invalidateQueries({
        queryKey: ['trips', tripId, 'join-requests'],
      });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
export const useApproveJoinRequest = (tripId: string) =>
  useJoinDecision(tripId, 'approve');
export const useRejectJoinRequest = (tripId: string) =>
  useJoinDecision(tripId, 'reject');
