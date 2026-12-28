import { operationKey } from './operationKey';
import apiClient, { ApiResponse, PaginatedResponse } from './client';
import { ITrip } from '../../types/trip.types';
import { IContact, ITravelPlan } from '../../types/travelPlan.types';

export const tripsApi = {
  // ───────────────────────────────────────────────────────────────────────────
  // TRIP TEMPLATES & CREATION
  // ───────────────────────────────────────────────────────────────────────────

  getTemplates: async (): Promise<ApiResponse<{ templates: any[] }>> => {
    return apiClient.get('/trips/templates');
  },

  createFromTemplate: async (
    template: string,
    data: any,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(
      `/trips/template/${template}`,
      data,
      operationKey(data?.clientOperationId),
    );
  },

  create: async (data: any): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(
      '/trips',
      data,
      operationKey(data?.clientOperationId),
    );
  },

  // ───────────────────────────────────────────────────────────────────────────
  // TRIP CORE CRUD
  // ───────────────────────────────────────────────────────────────────────────

  getMyTrips: async (
    params?: any,
  ): Promise<
    ApiResponse<{
      trips: ITrip[];
      pagination: {
        totalCount: number;
        totalPages: number;
        page: number;
        limit: number;
      };
      stats: {
        activeTripsCount: number;
        totalSpentBase: number;
        totalCountries: number;
        totalTravelers: number;
      };
    }>
  > => {
    return apiClient.get('/trips', { params });
  },

  getTrip: async (tripId: string): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.get(`/trips/${tripId}`);
  },

  updateTrip: async (
    tripId: string,
    data: any,
    operationId?: string,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.patch(`/trips/${tripId}`, data, operationKey(operationId));
  },

  archiveTrip: async (
    tripId: string,
    operationId?: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}`, operationKey(operationId));
  },

  unarchiveTrip: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.post(`/trips/${tripId}/unarchive`);
  },

  deleteTripPermanent: async (
    tripId: string,
    operationId?: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(
      `/trips/${tripId}/permanent`,
      operationKey(operationId),
    );
  },

  // ───────────────────────────────────────────────────────────────────────────
  // TRIP DASHBOARD & INSIGHTS
  // ───────────────────────────────────────────────────────────────────────────

  // Core Trip Dashboard Summary (Balances, Budget Health, etc.)
  getTripSummary: async (
    tripId: string,
  ): Promise<ApiResponse<{ summary: any }>> => {
    return apiClient.get(`/trips/${tripId}/summary`);
  },

  getInsights: async (tripId: string): Promise<ApiResponse<any>> => {
    return apiClient.get(`/trips/${tripId}/insights`);
  },

  getTripStory: async (
    tripId: string,
  ): Promise<ApiResponse<{ story: any }>> => {
    return apiClient.get(`/trips/${tripId}/story`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // STOPS API
  // ───────────────────────────────────────────────────────────────────────────

  addStop: async (
    tripId: string,
    data: any,
    operationId?: string,
  ): Promise<ApiResponse<{ stop: any; trip: ITrip }>> => {
    return apiClient.post(
      `/trips/${tripId}/stops`,
      data,
      operationKey(operationId),
    );
  },

  updateStop: async (
    tripId: string,
    stopId: string,
    data: any,
    operationId?: string,
  ): Promise<ApiResponse<{ stop: any }>> => {
    return apiClient.patch(
      `/trips/${tripId}/stops/${stopId}`,
      data,
      operationKey(operationId),
    );
  },

  updateStopRate: async (
    tripId: string,
    stopId: string,
    data: any,
  ): Promise<ApiResponse<{ stop: any }>> => {
    return apiClient.patch(`/trips/${tripId}/stops/${stopId}/rate`, data);
  },

  reorderStops: async (
    tripId: string,
    stopIds: string[],
  ): Promise<ApiResponse<{ stops: any[] }>> => {
    return apiClient.patch(`/trips/${tripId}/stops/reorder`, { stopIds });
  },

  deleteStop: async (
    tripId: string,
    stopId: string,
    operationId?: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(
      `/trips/${tripId}/stops/${stopId}`,
      operationKey(operationId),
    );
  },

  // ───────────────────────────────────────────────────────────────────────────
  // MEMBERS API
  // ───────────────────────────────────────────────────────────────────────────

  getMembers: async (
    tripId: string,
  ): Promise<ApiResponse<{ members: any[] }>> => {
    return apiClient.get(`/trips/${tripId}/members`);
  },

  addMember: async (
    tripId: string,
    userId: string,
    role = 'member',
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(`/trips/${tripId}/members`, { userId, role });
  },

  updateMemberRole: async (
    tripId: string,
    userId: string,
    role: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.patch(`/trips/${tripId}/members/${userId}/role`, { role });
  },

  removeMember: async (
    tripId: string,
    userId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/members/${userId}`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // INVITES API
  // ───────────────────────────────────────────────────────────────────────────

  getTripPreview: async (
    inviteCode: string,
  ): Promise<ApiResponse<{ trip: any }>> => {
    return apiClient.get(`/trips/join/${inviteCode}`);
  },

  joinTrip: async (
    inviteCode: string,
  ): Promise<ApiResponse<{ joinRequest: any }>> => {
    return apiClient.post(`/trips/join/${inviteCode}`);
  },

  generateInvite: async (
    tripId: string,
    expiresInDays?: number,
  ): Promise<
    ApiResponse<{ inviteCode: string; expiresAt: string; joinUrl: string }>
  > => {
    return apiClient.post(`/trips/${tripId}/invite/generate`, {
      expiresInDays,
    });
  },

  revokeInvite: async (tripId: string): Promise<ApiResponse<void>> => {
    return apiClient.delete(`/trips/${tripId}/invite`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // JOIN REQUESTS API
  // ───────────────────────────────────────────────────────────────────────────

  getPendingJoinRequests: async (
    tripId: string,
  ): Promise<ApiResponse<{ requests: any[]; count: number }>> => {
    return apiClient.get(`/trips/${tripId}/join-requests`);
  },

  approveJoinRequest: async (
    tripId: string,
    requestId: string,
  ): Promise<ApiResponse<{ trip: ITrip }>> => {
    return apiClient.post(
      `/trips/${tripId}/join-requests/${requestId}/approve`,
    );
  },

  rejectJoinRequest: async (
    tripId: string,
    requestId: string,
  ): Promise<ApiResponse<void>> => {
    return apiClient.post(`/trips/${tripId}/join-requests/${requestId}/reject`);
  },

  getAdminJoinRequests: async (): Promise<
    ApiResponse<{ requests: any[]; count: number }>
  > => {
    return apiClient.get('/trips/join-requests/all');
  },

  // ───────────────────────────────────────────────────────────────────────────
  // TRAVEL PLAN API
  // ───────────────────────────────────────────────────────────────────────────

  getTravelPlan: async (
    tripId: string,
    params?: { sections?: string },
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan`, { params });
  },

  getTravelPlanSection: async (
    tripId: string,
    section: string,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan/section/${section}`);
  },

  getTravelPlanOverview: async (
    tripId: string,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan/overview`);
  },

  updateTravelPlan: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(`/trips/${tripId}/plan`, data);
  },

  updatePlanSection: async (
    tripId: string,
    section: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/section/${section}`, data);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // BUDGET
  // ───────────────────────────────────────────────────────────────────────────

  getBudgetAnalysis: async (
    tripId: string,
  ): Promise<ApiResponse<{ data: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan/budget`);
  },

  updateBudget: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/budget`, data);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // CHECKLIST
  // ───────────────────────────────────────────────────────────────────────────

  addChecklistItem: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.post(`/trips/${tripId}/plan/checklist`, data);
  },

  updateChecklistItem: async (
    tripId: string,
    itemId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/checklist/${itemId}`, data);
  },

  toggleChecklistItem: async (
    tripId: string,
    itemId: string,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/checklist/${itemId}/toggle`);
  },

  deleteChecklistItem: async (
    tripId: string,
    itemId: string,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/checklist/${itemId}`);
  },

  getUrgentChecklistItems: async (
    tripId: string,
  ): Promise<ApiResponse<any[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/checklist/urgent`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // ITINERARY
  // ───────────────────────────────────────────────────────────────────────────

  generateItinerary: async (
    tripId: string,
    expectedVersion: number,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.post(`/trips/${tripId}/plan/itinerary/generate`, {
      expectedVersion,
    });
  },

  addItineraryDay: async (
    tripId: string,
    data: Record<string, unknown> & { expectedVersion: number },
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.post(`/trips/${tripId}/plan/itinerary`, data);
  },

  updateItineraryDay: async (
    tripId: string,
    dayId: string,
    data: Record<string, unknown> & { expectedVersion: number },
    idempotencyKey?: string,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/itinerary/${dayId}`,
      data,
      operationKey(idempotencyKey),
    );
  },

  deleteItineraryDay: async (
    tripId: string,
    dayId: string,
    expectedVersion: number,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/itinerary/${dayId}`, {
      params: { expectedVersion },
    });
  },

  // ───────────────────────────────────────────────────────────────────────────
  // BOOKINGS (FLIGHTS, ACCOMMODATION, TRANSPORT)
  // ───────────────────────────────────────────────────────────────────────────

  addFlight: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: any }>> => {
    return apiClient.post(`/trips/${tripId}/plan/flights`, data);
  },

  updateFlight: async (
    tripId: string,
    flightId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/flights/${flightId}`, data);
  },

  deleteFlight: async (
    tripId: string,
    flightId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/flights/${flightId}`);
  },

  getUpcomingFlights: async (tripId: string): Promise<ApiResponse<any[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/flights/upcoming`);
  },

  addAccommodation: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/accommodations`, data);
  },

  updateAccommodation: async (
    tripId: string,
    accommodationId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/accommodations/${accommodationId}`,
      data,
    );
  },

  deleteAccommodation: async (
    tripId: string,
    accommodationId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.delete(
      `/trips/${tripId}/plan/accommodations/${accommodationId}`,
    );
  },

  addTransport: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/transport`, data);
  },

  updateTransport: async (
    tripId: string,
    transportId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/transport/${transportId}`,
      data,
    );
  },

  deleteTransport: async (
    tripId: string,
    transportId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/transport/${transportId}`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // PACKING LIST API
  // ───────────────────────────────────────────────────────────────────────────

  addPackingItem: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/packing`, data);
  },

  assignPackingItem: async (
    tripId: string,
    categoryId: string,
    itemId: string,
    data: { assignedTo: string | null; expectedAssignedTo: string | null },
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/packing/${encodeURIComponent(categoryId)}/items/${encodeURIComponent(itemId)}/assignment`,
      data,
    );
  },

  togglePackingItem: async (
    tripId: string,
    categoryId: string,
    itemId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/packing/${categoryId}/items/${itemId}/toggle`,
    );
  },

  deletePackingItem: async (
    tripId: string,
    categoryId: string,
    itemId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.delete(
      `/trips/${tripId}/plan/packing/${categoryId}/items/${itemId}`,
    );
  },

  initializePackingList: async (
    tripId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/packing/init`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // DOCUMENTS API
  // ───────────────────────────────────────────────────────────────────────────

  addDocument: async (
    tripId: string,
    data: any,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/documents`, data);
  },

  verifyDocument: async (
    tripId: string,
    documentId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/documents/${documentId}/verify`,
    );
  },

  getExpiringDocuments: async (tripId: string): Promise<ApiResponse<any[]>> => {
    return apiClient.get(`/trips/${tripId}/plan/documents/expiring`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // CONTACTS API
  // ───────────────────────────────────────────────────────────────────────────

  getContacts: async (
    tripId: string,
  ): Promise<ApiResponse<{ data: IContact[] }>> => {
    return apiClient.get(`/trips/${tripId}/plan/contacts`);
  },

  addContact: async (
    tripId: string,
    data: Partial<IContact>,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.post(`/trips/${tripId}/plan/contacts`, data);
  },

  updateContact: async (
    tripId: string,
    contactId: string,
    data: Partial<IContact>,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(`/trips/${tripId}/plan/contacts/${contactId}`, data);
  },

  deleteContact: async (
    tripId: string,
    contactId: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.delete(`/trips/${tripId}/plan/contacts/${contactId}`);
  },

  setPrimaryContact: async (
    tripId: string,
    contactId: string,
    type: string,
  ): Promise<ApiResponse<{ plan: ITravelPlan }>> => {
    return apiClient.patch(
      `/trips/${tripId}/plan/contacts/${contactId}/primary`,
      { type },
    );
  },

  // ───────────────────────────────────────────────────────────────────────────
  // PROGRESS & PLAN SUMMARY
  // ───────────────────────────────────────────────────────────────────────────

  getPlanningProgress: async (
    tripId: string,
  ): Promise<ApiResponse<{ data: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan/progress`);
  },

  // Renamed from getTripSummary to getPlanSummary to avoid conflict with the core trip summary above
  getPlanSummary: async (
    tripId: string,
  ): Promise<ApiResponse<{ data: any }>> => {
    return apiClient.get(`/trips/${tripId}/plan/summary`);
  },

  // ───────────────────────────────────────────────────────────────────────────
  // PLAN ACTIVATION & COMPLETION
  // ───────────────────────────────────────────────────────────────────────────

  validateTripActivation: async (
    tripId: string,
  ): Promise<
    ApiResponse<{ ready: boolean; issues: string[]; warnings: string[] }>
  > => {
    return apiClient.get(`/trips/${tripId}/plan/validate-activation`);
  },

  activateTravelPlan: async (
    tripId: string,
  ): Promise<ApiResponse<{ trip: ITrip; plan: any }>> => {
    return apiClient.post(`/trips/${tripId}/plan/activate`);
  },

  completeTrip: async (tripId: string): Promise<ApiResponse<any>> => {
    return apiClient.post(`/trips/${tripId}/plan/complete`);
  },
};
