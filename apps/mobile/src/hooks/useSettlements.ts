import {
  readLiveSettlementPaymentLink,
  type PaymentLinkReview,
} from '../services/liveSettlementPaymentLink';
import {
  isVerifiedSettlementSnapshot,
  settlementIdentity,
  type SettlementRevertReview,
  type SettlementPayerReview,
} from '../utils/settlementState';
import {
  useQuery,
  useMutation,
  useQueryClient,
  QueryClient,
} from '@tanstack/react-query';
import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { settlementsApi } from '../services/api';
import { queryKeys } from './queryKeys';
import { showToast } from '../utils/toast';
import { closeKnownNotificationClaim } from '../utils/notificationClaims';

// The mutation response has the committed transaction snapshot. Prevent an
// earlier GET from replacing it before the invalidated authoritative read.
export async function applyCommittedSettlement(
  queryClient: QueryClient,
  tripId: string,
  data: any,
  epoch: number,
) {
  assertSessionEpoch(epoch);
  await queryClient.cancelQueries({
    queryKey: queryKeys.settlements.detail(tripId),
  });
  assertSessionEpoch(epoch);
  if (
    isVerifiedSettlementSnapshot(data?.settlement, tripId) &&
    data?.summary?.isStale !== true
  ) {
    queryClient.setQueryData(queryKeys.settlements.detail(tripId), {
      settlement: data.settlement,
      summary: data.summary,
      canonicalTripId: tripId,
    });
  }
}

function invalidateSettlementRelatedQueries(
  queryClient: QueryClient,
  tripId: string,
): void {
  queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.detail(tripId),
  });
  queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.summary(tripId),
  });
  queryClient.invalidateQueries({
    queryKey: queryKeys.settlements.history(tripId),
  });
  queryClient.invalidateQueries({ queryKey: queryKeys.settlements.mine });
  queryClient.invalidateQueries({ queryKey: ['settlements'] });
  queryClient.invalidateQueries({ queryKey: ['balances'] });
  queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  queryClient.invalidateQueries({ queryKey: ['friends'] });
  queryClient.invalidateQueries({ queryKey: ['notifications'] });
  queryClient.invalidateQueries({
    queryKey: queryKeys.expenses.byTrip(tripId),
  });
  queryClient.invalidateQueries({
    queryKey: queryKeys.trips.summary(tripId),
  });
  queryClient.invalidateQueries({
    queryKey: queryKeys.trips.detail(tripId),
  });
}
import {
  settlementRepository,
  type SettlementSummary,
} from '../repositories/settlement.repository';
import { resolveSettlementTrip } from '../services/settlementTripIdentity';
import { toMajorUnits } from '../utils/money/money';

function localSettlementPreview(summary: SettlementSummary, currency: string) {
  if (summary.baseCurrency !== currency)
    throw new Error('Local settlement currency changed');
  return {
    ...summary,
    localPreview: true,
    totalTransactions: summary.transactions.length,
    pendingCount: summary.transactions.length,
    initiatedCount: 0,
    confirmedCount: 0,
    disputedCount: 0,
    totalAmount: toMajorUnits(
      summary.transactions.reduce((sum, t) => sum + t.amountMinor, 0),
      currency,
    ),
  };
}

// ============================================================
// Get/Create Settlement
// ============================================================

export function useSettlement(tripId: string) {
  return useQuery({
    queryKey: queryKeys.settlements.detail(tripId),
    queryFn: async () => {
      const epoch = getSessionEpoch();
      const route = await resolveSettlementTrip(tripId, epoch);
      assertSessionEpoch(epoch);
      if (route.kind === 'local') {
        // A local draft can show a read-only estimate, never an actionable
        // payment claim or a server-confirmed zero balance.
        const localSummary = await settlementRepository.computeLocalSettlement(
          route.tripId,
          false,
        );
        assertSessionEpoch(epoch);
        return {
          settlement: localSettlementPreview(localSummary, route.baseCurrency),
          summary: localSummary,
        } as any;
      }
      // A remote failure is not evidence of zero debt. Preserve the query's
      // prior snapshot, but surface the error instead of fabricating a local empty result.
      const response = await settlementsApi.getSettlement(route.tripId);
      assertSessionEpoch(epoch);
      if (
        !response.success ||
        !response.data ||
        !Object.prototype.hasOwnProperty.call(response.data, 'settlement')
      ) {
        throw new Error(
          response.message || 'Settlement balances are unavailable.',
        );
      }
      const settlement = response.data.settlement;
      if (
        (settlement !== null &&
          !isVerifiedSettlementSnapshot(settlement, route.tripId)) ||
        response.data.summary?.isStale === true
      ) {
        throw new Error('Settlement balances are unavailable.');
      }
      if (settlement) {
        await settlementRepository
          .reconcileServerSettlement(route.tripId, settlement)
          .catch(() => {});
      }
      assertSessionEpoch(epoch);
      return { ...response.data, canonicalTripId: route.tripId };
    },
    enabled: !!tripId,
    staleTime: 15 * 1000, // Cache for 15s to avoid duplicate recalculations
  });
}

// ============================================================
// Calculate Settlement
// ============================================================

export function useCalculateSettlement() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async (tripId: string) => {
      const epoch = getSessionEpoch();
      const route = await resolveSettlementTrip(tripId, epoch);
      assertSessionEpoch(epoch);
      if (route.kind === 'local') {
        const localSummary = await settlementRepository.computeLocalSettlement(
          route.tripId,
          false,
        );
        assertSessionEpoch(epoch);
        const preview = localSettlementPreview(
          localSummary,
          route.baseCurrency,
        );
        queryClient.setQueryData(queryKeys.settlements.detail(tripId), {
          settlement: preview,
          summary: localSummary,
        });
        return preview;
      }

      const response = await settlementsApi.calculateSettlement(route.tripId);
      assertSessionEpoch(epoch);
      if (
        !response.success ||
        !response.data ||
        !isVerifiedSettlementSnapshot(response.data.settlement, route.tripId)
      ) {
        throw new Error(response.message || 'Could not calculate settlements.');
      }
      return response.data.settlement;
    },
    onSuccess: async (data, tripId, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      const canonical = settlementIdentity(data?.tripId);
      if (canonical && !(data as any)?.localPreview) {
        await applyCommittedSettlement(
          queryClient,
          canonical,
          { settlement: data },
          epoch,
        );
        if (epoch !== getSessionEpoch()) return;
      }
      invalidateSettlementRelatedQueries(queryClient, tripId);
      if (canonical && canonical !== tripId)
        invalidateSettlementRelatedQueries(queryClient, canonical);
    },
  });
}

// ============================================================
// Initiate UPI Payment
// ============================================================

export function usePaymentLink() {
  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
      review,
    }: {
      tripId: string;
      transactionId: string;
      review: PaymentLinkReview;
    }) => {
      const epoch = getSessionEpoch();
      const route = await resolveSettlementTrip(tripId, epoch);
      assertSessionEpoch(epoch);
      if (route.kind !== 'remote')
        throw new Error('Payment unavailable for an unsynced trip');
      return readLiveSettlementPaymentLink(
        route.tripId,
        transactionId,
        review,
        epoch,
      );
    },
  });
}

export function useInitiatePayment() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      transactionId,
      review,
    }: {
      tripId: string;
      transactionId: string;
      review: SettlementPayerReview;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.initiatePayment(
        tripId,
        transactionId,
        review,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: (_, { tripId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
    },
  });
}

// ============================================================
// Confirm Payment (legacy body-based)
// ============================================================

export function useConfirmPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      claimId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
      claimId: string;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.confirmPayment(
        tripId,
        transactionId,
        claimId,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data: any, { tripId, transactionId, claimId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      await closeKnownNotificationClaim(
        queryClient,
        { tripId, transactionId, claimId },
        'confirmed',
        epoch,
      );
      if (epoch !== getSessionEpoch()) return;
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.success('Payment Confirmed! 🎉', 'Payment receipt recorded.');
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Queued',
          'Payment is recorded. Recipient notification will sync shortly.',
        );
      }
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not confirm payment.';
      showToast.error('Confirmation Failed', message);
    },
  });
}

// ============================================================
// Confirm Transaction (URL-based, preferred)
// ============================================================

export function useConfirmTransaction() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      claimId,
      transactionId,
      notes,
    }: {
      tripId: string;
      transactionId: string;
      claimId: string;
      notes?: string;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.confirmTransaction(
        tripId,
        transactionId,
        notes,
        claimId,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data: any, { tripId, transactionId, claimId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      await closeKnownNotificationClaim(
        queryClient,
        { tripId, transactionId, claimId },
        'confirmed',
        epoch,
      );
      if (epoch !== getSessionEpoch()) return;
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.success('Payment Confirmed! 🎉', 'Payment receipt recorded.');
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Queued',
          'Payment is recorded. Recipient notification will sync shortly.',
        );
      }
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not confirm transaction.';
      showToast.error('Confirmation Failed', message);
    },
  });
}

// ============================================================
// Settle All — Payer initiates all outstanding payments
// ============================================================

export function useSettleAll() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({ tripId }: { tripId: string }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.settleAll(tripId);
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data: any, { tripId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.success(
        'Transfers Marked as Sent 💸',
        'Recipients notified to confirm receipt.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Pending',
          'Payments initiated. Notification delivery will retry.',
        );
      }
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not initiate transfers.';
      showToast.error('Action Failed', message);
    },
  });
}

// ============================================================
// Settle Selected — Payer initiates chosen transactions
// ============================================================

export function useSettleSelected() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      transactionIds,
    }: {
      tripId: string;
      transactionIds: string[];
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.settleSelected(
        tripId,
        transactionIds,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data: any, { tripId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.success(
        'Payments Marked as Sent 💸',
        'Selected payments updated.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Pending',
          'Payments initiated. Notification delivery will retry.',
        );
      }
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not initiate selected payments.';
      showToast.error('Action Failed', message);
    },
  });
}

// ============================================================
// Settle Single — Payer marks a single payment as paid
// ============================================================

export function useSettleSingle() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      transactionId,
      partialAmount,
      review,
    }: {
      tripId: string;
      transactionId: string;
      partialAmount?: number;
      review: SettlementPayerReview;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.settleSingle(
        tripId,
        transactionId,
        review,
        partialAmount,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data: any, { tripId }, epoch) => {
      // A same-key replay may return a previous committed claim receipt.
      // Refresh the authoritative current settlement rather than overwriting it.
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.success(
        'Payment Marked as Sent 💸',
        'Review the current transfer status; the recipient must confirm receipt.',
      );
      if (data?.notificationStatus === 'FAILED') {
        showToast.info(
          'Notification Pending',
          'Payment recorded. Notification delivery will retry.',
        );
      }
    },
    onError: (err: any, _variables, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      const status = err?.statusCode ?? err?.response?.status;
      if (
        err?.code === 'SETTLEMENT_ACK_UNVERIFIED' ||
        status === undefined ||
        status === 408 ||
        status >= 500
      ) {
        showToast.info(
          'Payment report not confirmed',
          'Retry the exact saved claim or refresh before reporting another payment.',
        );
        return;
      }
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not mark payment as sent.';
      showToast.error('Action Failed', message);
    },
  });
}

// ============================================================
// Reject Payment — Receiver rejects a payment claim
// ============================================================

export function useRejectPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      claimId,
      transactionId,
      reason,
    }: {
      tripId: string;
      transactionId: string;
      claimId: string;
      reason: string;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.rejectPayment(
        tripId,
        transactionId,
        reason,
        claimId,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: async (data, { tripId, transactionId, claimId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      await closeKnownNotificationClaim(
        queryClient,
        { tripId, transactionId, claimId },
        'rejected',
        epoch,
      );
      if (epoch !== getSessionEpoch()) return;
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.info('Payment Rejected', 'Payer notified to retry transfer.');
    },
  });
}

// ============================================================
// Revert Payment — Reset initiated/confirmed payment back to pending
// ============================================================

export function useRevertPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      transactionId,
      claimId,
      version,
      reason,
    }: SettlementRevertReview & {
      tripId: string;
      transactionId: string;
      reason?: string;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.revertPayment(
        tripId,
        transactionId,
        { claimId, version },
        reason,
      );
      assertSessionEpoch(epoch);
      if (!response?.success || response.data?.closedClaimId !== claimId)
        throw new Error(
          response?.message ||
            'Review the current payment claim before retrying.',
        );
      return response.data;
    },
    onSuccess: async (data, { tripId, transactionId, claimId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      // A successful mutation alone is not closure evidence: require the
      // exact committed withdrawn claim ID echoed by the guarded backend.
      if (claimId !== null && data.closedClaimId === claimId) {
        await closeKnownNotificationClaim(
          queryClient,
          { tripId, transactionId, claimId },
          'withdrawn',
          epoch,
        );
        if (epoch !== getSessionEpoch()) return;
      }
      await applyCommittedSettlement(queryClient, tripId, data, epoch);
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.info('Payment Reverted', 'Transaction reset back to pending.');
    },
    onError: (err: any, { tripId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.info(
        'Review payment',
        err?.message || 'Refresh the settlement before retrying.',
      );
    },
  });
}

// ============================================================
// Remind Payer — Receiver sends a 30-min-cooldown reminder
// ============================================================

export function useRemindPayer() {
  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
    }) => {
      const response = await settlementsApi.remindPayer(tripId, transactionId);
      return response.data;
    },
    onSuccess: () => {
      showToast.success(
        'Reminder Sent! 🔔',
        'A gentle reminder was sent to the payer.',
      );
    },
    onError: (err: any) => {
      const message =
        err?.response?.data?.message ||
        err?.message ||
        'Could not send reminder.';
      showToast.error('Reminder Failed', message);
    },
  });
}

// ============================================================
// Dispute Payment
// ============================================================

export function useDisputePayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
    }) => {
      const response = await settlementsApi.disputePayment(
        tripId,
        transactionId,
      );
      return response.data?.settlement;
    },
    onSuccess: (_, { tripId }) => {
      invalidateSettlementRelatedQueries(queryClient, tripId);
      showToast.warning(
        'Dispute Flagged ⚠️',
        'Flagged for review by the trip admin.',
      );
    },
  });
}

// ============================================================
// Get Settlement History
// ============================================================

export function useSettlementHistory(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: queryKeys.settlements.history(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSettlementHistory(tripId);
      if (response?.success === false) {
        throw new Error(
          response.message || 'Settlement history is unavailable.',
        );
      }
      const data = response?.data;
      if (Array.isArray(data)) return data;
      if (Array.isArray((data as any)?.data)) return (data as any).data;
      if (Array.isArray((data as any)?.history)) return (data as any).history;
      throw new Error('Settlement history is unavailable.');
    },
    enabled: (options?.enabled ?? true) && !!tripId,
    staleTime: 30 * 1000,
  });
}

// ============================================================
// Get My Settlements
// ============================================================

export function useMySettlements() {
  return useQuery({
    queryKey: queryKeys.settlements.mine,
    queryFn: async () => {
      const response = await settlementsApi.getMySettlements();
      return response.data;
    },
    staleTime: 10 * 1000,
  });
}

// ============================================================
// Get Settlement Summary
// ============================================================

export function useSettlementSummary(tripId: string) {
  return useQuery({
    queryKey: queryKeys.settlements.summary(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSummary(tripId);
      return response.data;
    },
    enabled: !!tripId,
    staleTime: 15 * 1000,
  });
}

// ============================================================
// Retry Payment
// ============================================================

export function useRetryPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    onMutate: () => getSessionEpoch(),
    mutationFn: async ({
      tripId,
      transactionId,
      review,
    }: {
      tripId: string;
      transactionId: string;
      review: SettlementPayerReview;
    }) => {
      const epoch = getSessionEpoch();
      const response = await settlementsApi.retryPayment(
        tripId,
        transactionId,
        review,
      );
      assertSessionEpoch(epoch);
      if (!response.success)
        throw new Error(response.message || 'Payment action unavailable');
      return response.data;
    },
    onSuccess: (_, { tripId }, epoch) => {
      if (epoch !== getSessionEpoch()) return;
      invalidateSettlementRelatedQueries(queryClient, tripId);
    },
  });
}
