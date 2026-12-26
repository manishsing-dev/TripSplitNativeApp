import { type SettlementPayerReview } from '../../../../utils/settlementState';
import {
  assertSessionEpoch,
  getSessionEpoch,
} from '../../../../db/sessionEpoch';
import {
  useQuery,
  useMutation,
  useQueryClient,
  QueryClient,
} from '@tanstack/react-query';
import { settlementsApi } from '../../../../core/api/services';
import { queryKeys } from '../../../../shared/hooks/queryKeys';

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
  queryClient.invalidateQueries({ queryKey: ['settlements', 'mine'] });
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

// ============================================================
// Get/Create Settlement
// ============================================================

export function useSettlement(tripId: string) {
  return useQuery({
    queryKey: queryKeys.settlements.detail(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSettlement(tripId);
      return response.data;
    },
    enabled: !!tripId,
  });
}

// ============================================================
// Calculate Settlement
// ============================================================

export function useCalculateSettlement() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (tripId: string) => {
      const response = await settlementsApi.calculateSettlement(tripId);
      return response.data?.settlement;
    },
    onSuccess: (_, tripId) => {
      invalidateSettlementRelatedQueries(queryClient, tripId);
    },
  });
}

// ============================================================
// Initiate UPI Payment
// ============================================================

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
// Confirm Payment
// ============================================================

export function useConfirmPayment() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({
      tripId,
      claimId,
      transactionId,
    }: {
      tripId: string;
      transactionId: string;
      claimId: string;
    }) => {
      const response = await settlementsApi.confirmPayment(
        tripId,
        transactionId,
        claimId,
      );
      return response.data;
    },
    onSuccess: (_, { tripId }) => {
      invalidateSettlementRelatedQueries(queryClient, tripId);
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
    },
  });
}

// ============================================================
// Get Settlement History
// ============================================================

export function useSettlementHistory(tripId: string) {
  return useQuery({
    queryKey: queryKeys.settlements.history(tripId),
    queryFn: async () => {
      const response = await settlementsApi.getSettlementHistory(tripId);
      return response.data;
    },
    enabled: !!tripId,
  });
}

// ============================================================
// Get My Settlements
// ============================================================

export function useMySettlements() {
  return useQuery({
    queryKey: ['settlements', 'mine'],
    queryFn: async () => {
      const response = await settlementsApi.getMySettlements();
      return response.data;
    },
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
