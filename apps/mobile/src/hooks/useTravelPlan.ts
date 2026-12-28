import {
  filterPlannerDocuments,
  plannerDocumentOwners,
} from '../utils/plannerDocumentPrivacy';
import { confirmedItineraryRevision } from '../utils/plannerItineraryReview';
// hooks/useTravelPlan.ts

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import {
  getSessionEpoch,
  getSyncAccountId,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import {
  getTripRevocationRevision,
  onTripRevocation,
} from '../db/tripRevocation';
import {
  plannerSectionScope,
  plannerAccessToken,
  onPlannerAccessChange,
  getPlannerAccessRevision,
  readScopedPlanner,
  readScopedPlannerAux,
  assertPlannerReadScope,
  type PlannerReadScope,
} from '../services/plannerReadPrivacy';
import { scopedPackingMutationReceipt } from '../utils/plannerPackingScope';
import { tripsApi } from '../services/api/trips.api';
import { queryKeys } from './queryKeys';
import { ITravelPlan, IContact } from '../types/travelPlan.types';

// ───────────────────────────────────────────────────────────────────────────
// PLAN & BUDGET HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function usePlannerReadScope(tripId: string) {
  const epoch = useSyncExternalStore(
    onSyncAccountChange,
    getSessionEpoch,
    getSessionEpoch,
  );
  const revision = useSyncExternalStore(
    onTripRevocation,
    getTripRevocationRevision,
    getTripRevocationRevision,
  );
  useSyncExternalStore(
    onPlannerAccessChange,
    getPlannerAccessRevision,
    getPlannerAccessRevision,
  );
  const owner = getSyncAccountId();
  const scope: PlannerReadScope | null =
    owner && tripId ? { owner, epoch, tripId, revision } : null;
  return { scope, token: scope ? plannerAccessToken(scope) : null };
}
export function usePlannerAuxQuery<T>(
  tripId: string,
  key: readonly unknown[],
  read: () => Promise<unknown>,
  parse: (data: unknown) => T,
  enabled = true,
  requireFresh = false,
) {
  const { scope, token } = usePlannerReadScope(tripId);
  const query = useQuery({
    queryKey: [
      ...key,
      'planner-scope',
      scope?.owner ?? null,
      scope?.epoch ?? null,
      scope?.revision ?? null,
    ],
    queryFn: () => {
      if (!scope) throw new Error('Planner information unavailable.');
      return readScopedPlannerAux(scope, read, parse);
    },
    enabled: Boolean(scope && enabled),
    retry: false,
    ...(requireFresh
      ? {
          staleTime: 0,
          refetchOnMount: 'always' as const,
          refetchOnWindowFocus: true,
        }
      : {}),
  });
  return {
    ...query,
    data:
      scope && token && !query.isError && query.data?.token === token
        ? query.data.data
        : undefined,
  };
}
const requirePlannerArray = (value: unknown): any[] => {
  if (!Array.isArray(value))
    throw new Error('Planner information unavailable.');
  return value;
};
function useScopedTravelPlan(
  tripId: string,
  sections?: string,
  enabled = true,
  directSection?: string,
) {
  const { scope, token } = usePlannerReadScope(tripId);
  const selection = plannerSectionScope(sections);
  const query = useQuery({
    queryKey: [
      ...queryKeys.trips.detail(tripId),
      'plan',
      selection?.key ?? 'invalid',
      directSection ? 'section' : 'query',
      scope?.owner ?? null,
      scope?.epoch ?? null,
      scope?.revision ?? null,
    ],
    queryFn: async () => {
      if (!scope || !selection)
        throw new Error('Planner information unavailable.');
      return readScopedPlanner(scope, selection, () =>
        directSection
          ? tripsApi.getTravelPlanSection(tripId, directSection)
          : tripsApi.getTravelPlan(tripId, sections ? { sections } : undefined),
      );
    },
    enabled: Boolean(scope && selection && enabled),
    retry: false,
  });
  const verified =
    scope && token && !query.isError && query.data?.token === token
      ? query.data
      : undefined;
  return {
    ...query,
    data: verified?.data,
    isOfflineCached: verified?.offline === true,
  };
}
export function useTravelPlan(
  tripId: string,
  options?: { enabled?: boolean; sections?: string },
) {
  return useScopedTravelPlan(
    tripId,
    options?.sections,
    options?.enabled ?? true,
  );
}
export function useTravelPlanOverview(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useTravelPlan(tripId, {
    enabled: options?.enabled,
    sections: 'overview,budget',
  });
}
export function useTravelPlanSection(
  tripId: string,
  section: string,
  options?: { enabled?: boolean },
) {
  return useScopedTravelPlan(
    tripId,
    section,
    options?.enabled ?? true,
    section,
  );
}

export function useUpdateTravelPlan(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ITravelPlan>) =>
      tripsApi.updateTravelPlan(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateBudget(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.updateBudget(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// CHECKLIST HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addChecklistItem(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useToggleChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  const queryKey = [...queryKeys.trips.detail(tripId), 'plan'];

  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.toggleChecklistItem(tripId, itemId),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useUpdateChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, data }: { itemId: string; data: any }) =>
      tripsApi.updateChecklistItem(tripId, itemId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useDeleteChecklistItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (itemId: string) =>
      tripsApi.deleteChecklistItem(tripId, itemId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// ITINERARY HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (
      data: Record<string, unknown> & { expectedVersion: number },
    ) => {
      const result = await tripsApi.addItineraryDay(tripId, data);
      if (!confirmedItineraryRevision(result, tripId, data.expectedVersion))
        throw new Error(result?.message || 'Itinerary day not verified.');
      return result;
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      dayId,
      data,
    }: {
      dayId: string;
      data: Record<string, unknown> & { expectedVersion: number };
    }) => {
      const result = await tripsApi.updateItineraryDay(tripId, dayId, data);
      if (!confirmedItineraryRevision(result, tripId, data.expectedVersion))
        throw new Error(result?.message || 'Itinerary change not verified.');
      return result;
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useDeleteItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      dayId,
      expectedVersion,
    }: {
      dayId: string;
      expectedVersion: number;
    }) => {
      const result = await tripsApi.deleteItineraryDay(
        tripId,
        dayId,
        expectedVersion,
      );
      if (!confirmedItineraryRevision(result, tripId, expectedVersion))
        throw new Error(
          'Itinerary deletion not verified. Refresh before retrying.',
        );
      return result;
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useGenerateItinerary(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (expectedVersion: number) => {
      const result = await tripsApi.generateItinerary(tripId, expectedVersion);
      if (!confirmedItineraryRevision(result, tripId, expectedVersion, true))
        throw new Error(
          'Generated itinerary not verified. Refresh before retrying.',
        );
      return result;
    },
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// FLIGHT HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addFlight(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ flightId, data }: { flightId: string; data: any }) =>
      tripsApi.updateFlight(tripId, flightId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useDeleteFlight(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (flightId: string) => tripsApi.deleteFlight(tripId, flightId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}
// export function useDeleteTransport(tripId: string) {
//     const queryClient = useQueryClient();
//     return useMutation({
//         mutationFn: (transportId: string) => tripsApi.deleteTransport(tripId, transportId),
//         onSuccess: () => {
//             queryClient.invalidateQueries({ queryKey: [...queryKeys.trips.detail(tripId), 'plan'] });
//         },
//     });
// }

// ───────────────────────────────────────────────────────────────────────────
// PACKING LIST HOOKS
// ───────────────────────────────────────────────────────────────────────────

// export function useDeletePackingItem(tripId: string) {
//     const queryClient = useQueryClient();
//     return useMutation({
//         mutationFn: ({ categoryId, itemId }: { categoryId: string; itemId: string }) =>
//             tripsApi.deletePackingItem(tripId, categoryId, itemId),
//         onSuccess: () => {
//             queryClient.invalidateQueries({ queryKey: [...queryKeys.trips.detail(tripId), 'plan'] });
//         },
//     });
// }
// ───────────────────────────────────────────────────────────────────────────
// ACCOMMODATION HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addAccommodation(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      accommodationId,
      data,
    }: {
      accommodationId: string;
      data: any;
    }) => tripsApi.updateAccommodation(tripId, accommodationId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useDeleteAccommodation(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (accommodationId: string) =>
      tripsApi.deleteAccommodation(tripId, accommodationId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// TRANSPORT HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addTransport(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ transportId, data }: { transportId: string; data: any }) =>
      tripsApi.updateTransport(tripId, transportId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// PACKING LIST HOOKS
// ───────────────────────────────────────────────────────────────────────────

function useScopedPackingMutation(tripId: string) {
  const { scope, token } = usePlannerReadScope(tripId);
  return async (send: () => Promise<unknown>) => {
    if (!scope || !token)
      throw new Error('Refresh current trip packing before editing.');
    assertPlannerReadScope(scope, token);
    const raw = await send();
    assertPlannerReadScope(scope, token);
    const receipt = scopedPackingMutationReceipt(
      raw,
      tripId,
      plannerDocumentOwners(),
    );
    if (!receipt)
      throw new Error('Packing change unavailable; refresh before retrying.');
    return receipt;
  };
}
export function useAddPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const reviewedMutation = useScopedPackingMutation(tripId);
  return useMutation({
    mutationFn: (data: any) =>
      reviewedMutation(() => tripsApi.addPackingItem(tripId, data)),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useAssignPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const reviewedMutation = useScopedPackingMutation(tripId);
  const queryKey = [...queryKeys.trips.detail(tripId), 'plan'];
  return useMutation({
    mutationFn: (data: {
      categoryId: string;
      itemId: string;
      assignedTo: string | null;
      expectedAssignedTo: string | null;
    }) =>
      reviewedMutation(() =>
        tripsApi.assignPackingItem(tripId, data.categoryId, data.itemId, {
          assignedTo: data.assignedTo,
          expectedAssignedTo: data.expectedAssignedTo,
        }),
      ),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useTogglePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const reviewedMutation = useScopedPackingMutation(tripId);
  const queryKey = [...queryKeys.trips.detail(tripId), 'plan'];

  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) =>
      reviewedMutation(() =>
        tripsApi.togglePackingItem(tripId, categoryId, itemId),
      ),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useInitializePackingList(tripId: string) {
  const queryClient = useQueryClient();
  const reviewedMutation = useScopedPackingMutation(tripId);
  return useMutation({
    mutationFn: () =>
      reviewedMutation(() => tripsApi.initializePackingList(tripId)),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// DOCUMENTS HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useAddDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addDocument(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useVerifyDocument(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      tripsApi.verifyDocument(tripId, documentId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// CONTACTS HOOKS (NEW)
// ───────────────────────────────────────────────────────────────────────────

export function useGetContacts(tripId: string) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'contacts'],
    queryFn: async () => {
      const response = await tripsApi.getContacts(tripId);
      return response.data?.data as IContact[];
    },
    enabled: !!tripId,
  });
}

export function useAddContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<IContact>) => tripsApi.addContact(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'contacts'],
      });
    },
  });
}

export function useUpdateContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contactId,
      data,
    }: {
      contactId: string;
      data: Partial<IContact>;
    }) => tripsApi.updateContact(tripId, contactId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'contacts'],
      });
    },
  });
}

export function useDeleteContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactId: string) =>
      tripsApi.deleteContact(tripId, contactId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'contacts'],
      });
    },
  });
}

export function useSetPrimaryContact(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contactId, type }: { contactId: string; type: string }) =>
      tripsApi.setPrimaryContact(tripId, contactId, type),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'contacts'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// ACTIVATION & COMPLETION HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useActivateTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.activateTravelPlan(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
    },
  });
}

export function useCompleteTrip(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.completeTrip(tripId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.invalidateQueries({
        queryKey: queryKeys.trips.detail(tripId),
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// PROGRESS & SUMMARY HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function usePlanningProgress(tripId: string) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'progress'],
    queryFn: async () => {
      const response = await tripsApi.getPlanningProgress(tripId);
      return response.data?.data ?? response.data;
    },
    enabled: !!tripId,
  });
}

export function useUrgentChecklistItems(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return usePlannerAuxQuery(
    tripId,
    [...queryKeys.trips.detail(tripId), 'urgentChecklist'],
    () => tripsApi.getUrgentChecklistItems(tripId),
    requirePlannerArray,
    options?.enabled ?? true,
  );
}
export function useUpcomingFlights(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return usePlannerAuxQuery(
    tripId,
    [...queryKeys.trips.detail(tripId), 'upcomingFlights'],
    () => tripsApi.getUpcomingFlights(tripId),
    requirePlannerArray,
    options?.enabled ?? true,
  );
}
export function useExpiringDocuments(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return usePlannerAuxQuery(
    tripId,
    [...queryKeys.trips.detail(tripId), 'expiringDocuments'],
    () => tripsApi.getExpiringDocuments(tripId),
    value =>
      filterPlannerDocuments(
        requirePlannerArray(value),
        plannerDocumentOwners(),
      ),
    options?.enabled ?? true,
  );
}
export function useValidateTripActivation(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return usePlannerAuxQuery(
    tripId,
    [...queryKeys.trips.detail(tripId), 'validateActivation'],
    () => tripsApi.validateTripActivation(tripId),
    value => {
      const row = value as {
        ready?: unknown;
        issues?: unknown;
        warnings?: unknown;
      } | null;
      if (
        !row ||
        typeof row.ready !== 'boolean' ||
        !Array.isArray(row.issues) ||
        !Array.isArray(row.warnings) ||
        !row.issues.every(v => typeof v === 'string') ||
        !row.warnings.every(v => typeof v === 'string')
      )
        throw new Error('Trip activation review unavailable.');
      return {
        ready: row.ready,
        issues: row.issues as string[],
        warnings: row.warnings as string[],
      };
    },
    options?.enabled ?? true,
  );
}

export function useTripSummary(tripId: string) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'summary'],
    queryFn: async () => {
      const response = await tripsApi.getTripSummary(tripId);
      return response.data;
    },
    enabled: !!tripId,
  });
}

// ───────────────────────────────────────────────────────────────────────────
// TRANSPORT HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useDeleteTransport(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (transportId: string) =>
      tripsApi.deleteTransport(tripId, transportId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

// ───────────────────────────────────────────────────────────────────────────
// PACKING LIST HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useDeletePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const reviewedMutation = useScopedPackingMutation(tripId);
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) =>
      reviewedMutation(() =>
        tripsApi.deletePackingItem(tripId, categoryId, itemId),
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}
// ───────────────────────────────────────────────────────────────────────────
// COMPOSED MUTATIONS HOOK (For convenience)
// ───────────────────────────────────────────────────────────────────────────

export function usePlanMutations(tripId: string) {
  const updatePlan = useUpdateTravelPlan(tripId);
  const updateBudget = useUpdateBudget(tripId);
  const addChecklist = useAddChecklistItem(tripId);
  const updateChecklist = useUpdateChecklistItem(tripId);
  const toggleChecklist = useToggleChecklistItem(tripId);
  const deleteChecklist = useDeleteChecklistItem(tripId);
  const addItinerary = useAddItineraryDay(tripId);
  const updateItinerary = useUpdateItineraryDay(tripId);
  const deleteItinerary = useDeleteItineraryDay(tripId);
  const generateItinerary = useGenerateItinerary(tripId);
  const addFlight = useAddFlight(tripId);
  const updateFlight = useUpdateFlight(tripId);
  const deleteFlight = useDeleteFlight(tripId);
  const addHotel = useAddAccommodation(tripId);
  const updateHotel = useUpdateAccommodation(tripId);
  const deleteHotel = useDeleteAccommodation(tripId);
  const addTransport = useAddTransport(tripId);
  const updateTransport = useUpdateTransport(tripId);
  const deleteTransport = useDeleteTransport(tripId);
  const addPacking = useAddPackingItem(tripId);
  const assignPacking = useAssignPackingItem(tripId);
  const togglePacking = useTogglePackingItem(tripId);
  const deletePacking = useDeletePackingItem(tripId);
  const addContact = useAddContact(tripId);
  const updateContact = useUpdateContact(tripId);
  const deleteContact = useDeleteContact(tripId);
  const setPrimaryContact = useSetPrimaryContact(tripId);
  const addDocument = useAddDocument(tripId);
  const verifyDocument = useVerifyDocument(tripId);
  const activateTrip = useActivateTrip(tripId);
  const completeTrip = useCompleteTrip(tripId);
  const initializePacking = useInitializePackingList(tripId);

  return {
    // Plan
    updatePlan: updatePlan.mutate,
    updateBudget: updateBudget.mutate,

    // Checklist
    addChecklistItem: addChecklist.mutate,
    updateChecklistItem: updateChecklist.mutate,
    toggleChecklistItem: toggleChecklist.mutate,
    deleteChecklistItem: deleteChecklist.mutate,

    // Itinerary
    addItineraryDay: addItinerary.mutate,
    updateItineraryDay: updateItinerary.mutate,
    deleteItineraryDay: deleteItinerary.mutate,
    generateItinerary: generateItinerary.mutate,

    // Bookings
    addFlight: addFlight.mutate,
    updateFlight: updateFlight.mutate,
    deleteFlight: deleteFlight.mutate,
    addHotel: addHotel.mutate,
    updateHotel: updateHotel.mutate,
    deleteHotel: deleteHotel.mutate,
    addTransport: addTransport.mutate,
    updateTransport: updateTransport.mutate,
    deleteTransport: deleteTransport.mutate,

    // Packing
    addPackingItem: addPacking.mutate,
    assignPackingItem: assignPacking.mutateAsync,
    togglePackingItem: togglePacking.mutate,
    deletePackingItem: deletePacking.mutate,
    initializePackingList: initializePacking.mutate,

    // Documents
    addDocument: addDocument.mutate,
    verifyDocument: verifyDocument.mutate,

    // Contacts
    addContact: addContact.mutate,
    updateContact: updateContact.mutate,
    deleteContact: deleteContact.mutate,
    setPrimaryContact: setPrimaryContact.mutate,

    // Trip Actions
    activateTrip: activateTrip.mutate,
    completeTrip: completeTrip.mutate,

    // Loading states
    isMutating:
      updatePlan.isPending ||
      updateBudget.isPending ||
      addChecklist.isPending ||
      updateChecklist.isPending ||
      toggleChecklist.isPending ||
      deleteChecklist.isPending ||
      addItinerary.isPending ||
      updateItinerary.isPending ||
      deleteItinerary.isPending ||
      addFlight.isPending ||
      updateFlight.isPending ||
      deleteFlight.isPending ||
      addHotel.isPending ||
      updateHotel.isPending ||
      deleteHotel.isPending ||
      addTransport.isPending ||
      updateTransport.isPending ||
      deleteTransport.isPending ||
      addPacking.isPending ||
      assignPacking.isPending ||
      togglePacking.isPending ||
      deletePacking.isPending ||
      addDocument.isPending ||
      verifyDocument.isPending ||
      addContact.isPending ||
      updateContact.isPending ||
      deleteContact.isPending ||
      setPrimaryContact.isPending ||
      generateItinerary.isPending ||
      activateTrip.isPending ||
      completeTrip.isPending ||
      initializePacking.isPending,
  };
}
