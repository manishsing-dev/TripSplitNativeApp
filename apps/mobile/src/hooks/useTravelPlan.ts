import { successfulPlannerResponse } from '../utils/plannerItineraryReview';
// hooks/useTravelPlan.ts

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { tripsApi } from '../services/api/trips.api';
import { queryKeys } from './queryKeys';
import { ITravelPlan, IContact } from '../types/travelPlan.types';

// ───────────────────────────────────────────────────────────────────────────
// PLAN & BUDGET HOOKS
// ───────────────────────────────────────────────────────────────────────────

export function useTravelPlan(
  tripId: string,
  options?: { enabled?: boolean; sections?: string },
) {
  const sections = options?.sections;
  return useQuery({
    queryKey: sections
      ? [...queryKeys.trips.detail(tripId), 'plan', sections]
      : [...queryKeys.trips.detail(tripId), 'plan'],
    queryFn: async () => {
      try {
        const response = await tripsApi.getTravelPlan(
          tripId,
          sections ? { sections } : undefined,
        );
        const plan = response.data as unknown as ITravelPlan;
        if (plan && !sections) {
          const { getLocalDatabase } = require('../db');
          await getLocalDatabase()
            .setSyncMetadata(`plan_${tripId}`, JSON.stringify(plan))
            .catch(() => {});
        }
        return plan;
      } catch {
        try {
          const { getLocalDatabase } = require('../db');
          const cached = await getLocalDatabase().getSyncMetadata(
            `plan_${tripId}`,
          );
          if (cached) {
            return JSON.parse(cached) as ITravelPlan;
          }
        } catch {}

        return {
          tripId,
          budgetOverview: {
            total: 0,
            spent: 0,
            currency: 'INR',
            flights: 0,
            accommodation: 0,
            transport: 0,
            food: 0,
            activities: 0,
            shopping: 0,
            miscellaneous: 0,
          },
          checklist: [],
          packingList: [],
          flightDetails: [],
          accommodationDetails: [],
          transportDetails: [],
          itinerary: [],
          importantContacts: [],
          documents: [],
          notes: '',
        } as unknown as ITravelPlan;
      }
    },
    enabled: !!tripId && (options?.enabled ?? true),
  });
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
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'plan', 'section', section],
    queryFn: async () => {
      const response = await tripsApi.getTravelPlanSection(tripId, section);
      return response.data as unknown as ITravelPlan;
    },
    enabled: !!tripId && !!section && (options?.enabled ?? true),
  });
}

export function useUpdateTravelPlan(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: Partial<ITravelPlan>) =>
      tripsApi.updateTravelPlan(tripId, data),
    onSuccess: response => {
      queryClient.setQueryData(
        [...queryKeys.trips.detail(tripId), 'plan'],
        response.data,
      );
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
    onMutate: async (itemId: string) => {
      await queryClient.cancelQueries({ queryKey });
      const previousPlan = queryClient.getQueryData<ITravelPlan>(queryKey);

      if (previousPlan?.checklist) {
        queryClient.setQueryData<ITravelPlan>(queryKey, {
          ...previousPlan,
          checklist: previousPlan.checklist.map((item: any) => {
            const isMatch =
              item._id === itemId || item.id === itemId || item.item === itemId;
            return isMatch ? { ...item, checked: !item.checked } : item;
          }),
        });
      }

      return { previousPlan };
    },
    onError: (_err, _itemId, context) => {
      if (context?.previousPlan) {
        queryClient.setQueryData(queryKey, context.previousPlan);
      }
    },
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
    mutationFn: async (data: any) => {
      const result = await tripsApi.addItineraryDay(tripId, data);
      if (!successfulPlannerResponse(result, tripId))
        throw new Error(result?.message || 'Itinerary day not verified.');
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useUpdateItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ dayId, data }: { dayId: string; data: any }) => {
      const result = await tripsApi.updateItineraryDay(tripId, dayId, data);
      if (!successfulPlannerResponse(result, tripId))
        throw new Error(result?.message || 'Itinerary change not verified.');
      return result;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useDeleteItineraryDay(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dayId: string) => tripsApi.deleteItineraryDay(tripId, dayId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useGenerateItinerary(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.generateItinerary(tripId),
    onSuccess: () => {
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

export function useAddPackingItem(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: any) => tripsApi.addPackingItem(tripId, data),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [...queryKeys.trips.detail(tripId), 'plan'],
      });
    },
  });
}

export function useTogglePackingItem(tripId: string) {
  const queryClient = useQueryClient();
  const queryKey = [...queryKeys.trips.detail(tripId), 'plan'];

  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => tripsApi.togglePackingItem(tripId, categoryId, itemId),
    onMutate: async ({ categoryId, itemId }) => {
      await queryClient.cancelQueries({ queryKey });
      const previousPlan = queryClient.getQueryData<ITravelPlan>(queryKey);

      if (previousPlan?.packingList) {
        queryClient.setQueryData<ITravelPlan>(queryKey, {
          ...previousPlan,
          packingList: previousPlan.packingList.map((cat: any) => {
            const isCatMatch =
              cat._id === categoryId ||
              cat.id === categoryId ||
              cat.category === categoryId;
            if (!isCatMatch) return cat;
            return {
              ...cat,
              items: (cat.items || []).map((item: any) => {
                const isItemMatch =
                  item._id === itemId ||
                  item.id === itemId ||
                  item.name === itemId;
                return isItemMatch ? { ...item, checked: !item.checked } : item;
              }),
            };
          }),
        });
      }

      return { previousPlan };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousPlan) {
        queryClient.setQueryData(queryKey, context.previousPlan);
      }
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey });
    },
  });
}

export function useInitializePackingList(tripId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => tripsApi.initializePackingList(tripId),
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
    onSuccess: response => {
      queryClient.invalidateQueries({ queryKey: queryKeys.trips.all });
      queryClient.setQueryData(
        queryKeys.trips.detail(tripId),
        response.data?.trip,
      );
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
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'urgentChecklist'],
    queryFn: async () => {
      const response = await tripsApi.getUrgentChecklistItems(tripId);
      const raw = (response as any)?.data ?? response;
      return Array.isArray(raw) ? raw : [];
    },
    enabled: !!tripId && (options?.enabled ?? true),
  });
}

export function useUpcomingFlights(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'upcomingFlights'],
    queryFn: async () => {
      const response = await tripsApi.getUpcomingFlights(tripId);
      const raw = (response as any)?.data ?? response;
      return Array.isArray(raw) ? raw : [];
    },
    enabled: !!tripId && (options?.enabled ?? true),
  });
}

export function useExpiringDocuments(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'expiringDocuments'],
    queryFn: async () => {
      const response = await tripsApi.getExpiringDocuments(tripId);
      const raw = (response as any)?.data ?? response;
      return Array.isArray(raw) ? raw : [];
    },
    enabled: !!tripId && (options?.enabled ?? true),
  });
}

export function useValidateTripActivation(
  tripId: string,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: [...queryKeys.trips.detail(tripId), 'validateActivation'],
    queryFn: async () => {
      const response = await tripsApi.validateTripActivation(tripId);
      const raw = (response as any)?.data ?? response;
      return (raw || { ready: true, issues: [], warnings: [] }) as {
        ready: boolean;
        issues: string[];
        warnings: string[];
      };
    },
    enabled: (options?.enabled ?? true) && !!tripId,
  });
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
  return useMutation({
    mutationFn: ({
      categoryId,
      itemId,
    }: {
      categoryId: string;
      itemId: string;
    }) => tripsApi.deletePackingItem(tripId, categoryId, itemId),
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
