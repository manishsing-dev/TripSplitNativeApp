import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { invitationsApi } from '../services/api/invitations.api';
import { showToast } from '../utils/toast';
import {
  currentCollaborationScope,
  useCollaborationScope,
} from './useCollaborationScope';
import {
  assertDecisionReceipt,
  inboxId,
  inboxTripId,
  readInboxRows,
  readInvitationDetail,
  reviewInboxRow,
  sameInboxScope,
  verifyFreshInvitation,
  type InboxReview,
} from '../utils/collaborationInbox';

function useInvitationRows(kind: 'pending' | 'sent', enabled = true) {
  const scope = useCollaborationScope(),
    active = scope.userId !== 'anon' && enabled;
  const query = useQuery({
    queryKey: ['invitations', kind, scope],
    enabled: active,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async () => {
      const result = await (kind === 'pending'
        ? invitationsApi.getPending()
        : invitationsApi.getSent());
      if (!sameInboxScope(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      return readInboxRows<any>(result, 'invitations', scope);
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
export const usePendingInvitations = () => useInvitationRows('pending');
export const useSentInvitations = (options?: { enabled?: boolean }) =>
  useInvitationRows('sent', options?.enabled ?? true);

export function useSendInvitation() {
  const queryClient = useQueryClient(),
    scope = useCollaborationScope();
  return useMutation({
    mutationFn: async ({
      tripId,
      toUserId,
      email,
      message,
    }: {
      tripId: string;
      toUserId?: string;
      email?: string;
      message?: string;
    }) => {
      if (!sameInboxScope(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      const response = await invitationsApi.send({
        tripId,
        toUserId,
        email,
        message,
      });
      if (!sameInboxScope(scope, currentCollaborationScope()))
        throw new Error(
          'Account or region changed. Refresh the original account.',
        );
      assertDecisionReceipt(response);
      if (
        !inboxId(response.data?.invitation?._id) ||
        inboxTripId(response.data?.invitation?.tripId) !== tripId
      )
        throw new Error(
          'The server did not confirm the reviewed invitation. Refresh before retrying.',
        );
      return response.data?.invitation;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
    },
  });
}
type DecisionInput = string | InboxReview;
function useInvitationDecision(action: 'accept' | 'decline' | 'cancel') {
  const queryClient = useQueryClient(),
    scope = useCollaborationScope();
  return useMutation({
    mutationFn: async (input: DecisionInput) => {
      const id = typeof input === 'string' ? input : input.id;
      const reviewedScope = typeof input === 'string' ? scope : input.scope;
      if (
        !inboxId(id) ||
        !sameInboxScope(reviewedScope, currentCollaborationScope())
      )
        throw new Error('Account or region changed. Reopen the invitation.');
      const response = await invitationsApi.getById(id);
      if (!sameInboxScope(reviewedScope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      const row = readInvitationDetail<unknown>(response, id);
      const reviewed =
        typeof input === 'string' ? reviewInboxRow(row, reviewedScope) : input;
      if (!reviewed)
        throw new Error(
          'Invitation is no longer pending. Refresh and review again.',
        );
      const fresh = verifyFreshInvitation(
        row,
        reviewed,
        currentCollaborationScope(),
      );
      const result = await invitationsApi[action](fresh.id, fresh.updatedAt);
      if (!sameInboxScope(reviewedScope, currentCollaborationScope()))
        throw new Error(
          'Account or region changed. Check the original inbox before retrying.',
        );
      assertDecisionReceipt(
        result,
        action === 'accept' ? fresh.tripId : undefined,
      );
      return result;
    },
    onSuccess: () => {
      if (action === 'accept')
        showToast.success('Invitation Accepted', 'You have joined the trip.');
      else
        showToast.info(
          action === 'decline' ? 'Invitation Declined' : 'Invitation Cancelled',
        );
      for (const key of [
        'invitations',
        'notifications',
        'dashboard',
        ...(action === 'accept' ? ['trips', 'balances', 'settlements'] : []),
      ])
        queryClient.invalidateQueries({ queryKey: [key] });
    },
    onError: error => {
      showToast.fromError(error, 'Could not confirm invitation decision');
      queryClient.invalidateQueries({ queryKey: ['invitations'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });
}
export const useAcceptInvitation = () => useInvitationDecision('accept');
export const useDeclineInvitation = () => useInvitationDecision('decline');
export const useCancelInvitation = () => useInvitationDecision('cancel');
