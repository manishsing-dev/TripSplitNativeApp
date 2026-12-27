import { onlineCheckoutUnavailable } from '../../../utils/bookingCheckoutReview';
import apiClient from '../client';
import {
  Business,
  BusinessService,
  BusinessOffer,
  BusinessReview,
  ReviewSummary,
  BookingRequest,
  Reservation,
  BusinessConversation,
  BusinessMessage,
  VendorOrganizationPortfolio,
  ServiceTimeSlot,
  InventoryHold,
  BookingCheckoutResult,
} from '../../../types/local.types';

export const localDiscoverApi = {
  getNearbyBusinesses: (
    lat: number,
    lng: number,
    radius?: number,
    category?: string,
  ) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/nearby',
      {
        params: {
          lat: String(lat),
          lng: String(lng),
          radiusKm: String(radius || 15),
          category: category || undefined,
        },
      },
    ),

  getDestinationBusinesses: (
    city: string,
    country: string,
    category?: string,
  ) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/destination',
      {
        params: { city, country, category },
      },
    ),

  compareBusinesses: (ids: string) =>
    apiClient.get<{ success: boolean; data: Business[] }>(
      '/discover/businesses/compare',
      {
        params: { ids },
      },
    ),

  getBusinessDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: Business }>(
      `/discover/businesses/${id}`,
    ),

  getOrganizationPortfolio: (slug: string) =>
    apiClient.get<{ success: boolean; data: VendorOrganizationPortfolio }>(
      `/discover/org/${encodeURIComponent(slug)}`,
    ),

  getServiceTimeSlots: (
    serviceId: string,
    params?: { from?: string; to?: string },
  ) =>
    apiClient.get<{ success: boolean; data: ServiceTimeSlot[] }>(
      `/discover/services/${serviceId}/time-slots`,
      params ? { params } : undefined,
    ),

  createServiceHold: (
    serviceId: string,
    payload: {
      businessId?: string;
      schedulingMode?: string;
      startAt: string;
      endAt: string;
      slotId?: string;
      quantity?: number;
      ttlMinutes?: number;
      idempotencyKey?: string;
    },
  ) =>
    apiClient.post<{ success: boolean; data: InventoryHold }>(
      `/discover/services/${serviceId}/holds`,
      payload,
      payload.idempotencyKey
        ? { headers: { 'Idempotency-Key': payload.idempotencyKey } }
        : undefined,
    ),

  releaseServiceHold: (holdId: string) =>
    apiClient.delete<{ success: boolean; data?: InventoryHold }>(
      `/discover/holds/${holdId}`,
    ),

  checkoutBooking: (
    bookingRequestId: string,
    payload: {
      paymentMode: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      idempotencyKey?: string;
    },
  ) => {
    if (payload.paymentMode !== 'PAY_AT_HOST')
      return Promise.reject(onlineCheckoutUnavailable());
    return apiClient.post<{ success: boolean; data: BookingCheckoutResult }>(
      `/discover/bookings/${bookingRequestId}/checkout`,
      payload,
      payload.idempotencyKey
        ? { headers: { 'Idempotency-Key': payload.idempotencyKey } }
        : undefined,
    );
  },

  getBusinessServices: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessService[] }>(
      `/discover/businesses/${id}/services`,
    ),

  getBusinessOffers: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessOffer[] }>(
      `/discover/businesses/${id}/offers`,
    ),

  getBusinessReviews: (id: string) =>
    apiClient.get<{ success: boolean; data: BusinessReview[] }>(
      `/discover/businesses/${id}/reviews`,
    ),

  getReviewsSummary: (id: string) =>
    apiClient.get<{ success: boolean; data: ReviewSummary }>(
      `/discover/businesses/${id}/reviews/summary`,
    ),

  recordInteraction: (
    id: string,
    type: 'call' | 'whatsapp' | 'directions' | 'view' | 'enquiry',
  ) =>
    apiClient.post<{ success: boolean }>(
      `/discover/businesses/${id}/interactions`,
      { type, interactionType: type },
    ),

  reportBusiness: (
    id: string,
    issueTypeOrReason:
      'fake_info' | 'closed' | 'inappropriate' | 'other' | string,
    details?: string,
  ) => {
    const normalized = String(issueTypeOrReason || 'other').toLowerCase();
    let issueType: 'fake_info' | 'closed' | 'inappropriate' | 'other' = 'other';
    if (
      normalized === 'fake_info' ||
      normalized === 'closed' ||
      normalized === 'inappropriate' ||
      normalized === 'other'
    ) {
      issueType = normalized;
    } else if (
      normalized.includes('closed') ||
      normalized.includes('address')
    ) {
      issueType = 'closed';
    } else if (
      normalized.includes('fake') ||
      normalized.includes('misleading') ||
      normalized.includes('price')
    ) {
      issueType = 'fake_info';
    } else if (
      normalized.includes('inappropriate') ||
      normalized.includes('safety') ||
      normalized.includes('unresponsive')
    ) {
      issueType = 'inappropriate';
    }
    const mergedDetails =
      details ||
      (normalized !== issueType && normalized !== 'other'
        ? String(issueTypeOrReason)
        : undefined);
    return apiClient.post<{ success: boolean }>(
      `/discover/businesses/${id}/report`,
      {
        issueType,
        ...(mergedDetails ? { details: mergedDetails } : {}),
      },
    );
  },

  checkAvailability: (
    businessId: string,
    params: {
      serviceId?: string;
      checkIn: string;
      checkOut?: string;
      unitsNeeded?: number;
    },
  ) =>
    apiClient.get<{
      success: boolean;
      data: {
        businessId: string;
        serviceId: string;
        serviceName?: string;
        available: boolean;
        availableUnits: number;
        totalInventory: number;
        bookedUnits: number;
        startAt: string;
        endAt: string;
      };
    }>(`/discover/businesses/${businessId}/availability`, { params }),

  createBookingRequest: (
    businessId: string,
    payload: {
      serviceId?: string;
      bookingDate: string;
      checkInDate?: string;
      checkOutDate?: string;
      guestCount?: number;
      unitsCount?: number;
      tripId?: string;
      notes?: string;
      idempotencyKey?: string;
      holdId?: string;
      blueprintId?: string;
      paymentMode?: 'ONLINE_ESCROW' | 'PAY_AT_HOST';
      customInputs?: Record<string, unknown>;
    },
  ) => {
    const cleanBody: Record<string, any> = {
      bookingDate: payload.bookingDate,
      guestCount: Number(payload.guestCount) || 1,
      unitsCount: Number(payload.unitsCount) || 1,
    };
    if (payload.serviceId) cleanBody.serviceId = payload.serviceId;
    if (payload.checkInDate) cleanBody.checkInDate = payload.checkInDate;
    if (payload.checkOutDate) cleanBody.checkOutDate = payload.checkOutDate;
    if (payload.tripId) cleanBody.tripId = payload.tripId;
    if (payload.notes) cleanBody.notes = payload.notes;
    if (payload.holdId) cleanBody.holdId = payload.holdId;
    if (payload.blueprintId) cleanBody.blueprintId = payload.blueprintId;
    if (payload.paymentMode) cleanBody.paymentMode = payload.paymentMode;
    if (payload.customInputs) cleanBody.customInputs = payload.customInputs;
    if (payload.idempotencyKey)
      cleanBody.idempotencyKey = payload.idempotencyKey;

    return apiClient.post<{ success: boolean; data: BookingRequest }>(
      `/discover/businesses/${businessId}/booking-requests`,
      cleanBody,
      payload.idempotencyKey
        ? { headers: { 'Idempotency-Key': payload.idempotencyKey } }
        : undefined,
    );
  },

  cancelBookingRequest: (requestId: string, reason?: string) =>
    apiClient.post<{ success: boolean; data?: BookingRequest }>(
      `/discover/booking-requests/${requestId}/cancel`,
      reason ? { reason } : {},
    ),

  getTravelerBookings: (params?: {
    status?: string;
    page?: number;
    limit?: number;
  }) =>
    apiClient.get<{ success: boolean; data: BookingRequest[] }>(
      '/discover/traveler/bookings',
      params ? { params } : undefined,
    ),

  getTravelerBookingDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: BookingRequest }>(
      `/discover/traveler/bookings/${id}`,
    ),

  getTravelerBookingPaymentStatus: (id: string) =>
    apiClient.get<{ success: boolean; data: unknown }>(
      `/discover/traveler/bookings/${encodeURIComponent(id)}/payment-status`,
    ),

  getTravelerReservationDetail: (id: string) =>
    apiClient.get<{ success: boolean; data: Reservation }>(
      `/discover/traveler/reservations/${id}`,
    ),

  createReview: (
    businessId: string,
    payload: {
      rating: number;
      comment?: string;
      provenance:
        'VERIFIED_BOOKING' | 'VERIFIED_SERVICE' | 'VERIFIED_STAY' | 'DIRECT';
      reservationId?: string;
    },
  ) =>
    apiClient.post<{ success: boolean; data: BusinessReview }>(
      `/discover/businesses/${businessId}/reviews`,
      payload,
    ),

  reportReview: (reviewId: string, reason: string) =>
    apiClient.post<{ success: boolean }>(
      `/discover/reviews/${reviewId}/report`,
      { reason },
    ),

  recordAdEvent: (
    campaignId: string,
    type: 'impression' | 'click' | 'view' | 'business_view',
    meta?: {
      businessId?: string;
      placement?:
        | 'trip_local_feed'
        | 'trip_local_map'
        | 'trip_destination_page'
        | 'sponsored_business_card'
        | 'analytics_sponsor'
        | 'discovery_page'
        | 'organic';
      sessionId?: string;
      servingToken?: string;
      tripContext?: string;
    },
  ) =>
    apiClient.post<{ success: boolean }>('/discover/events', {
      eventType: type,
      placement: meta?.placement || 'discovery_page',
      businessId: meta?.businessId || campaignId,
      campaignId,
      sessionId: meta?.sessionId,
      servingToken: meta?.servingToken,
      tripContext: meta?.tripContext,
    }),

  getEligibleCampaigns: (category?: string, city?: string) =>
    apiClient.get<{ success: boolean; data: any[] }>(
      '/discover/campaigns/eligible',
      {
        params: { category, city },
      },
    ),

  getConversations: () =>
    apiClient.get<{ success: boolean; data: BusinessConversation[] }>(
      '/discover/traveler/conversations',
    ),

  startConversation: (
    businessId: string,
    payload?: { message?: string; bookingRequestId?: string },
  ) =>
    apiClient.post<{
      success: boolean;
      data: {
        conversation: BusinessConversation;
        message?: BusinessMessage | null;
      };
    }>(`/discover/businesses/${businessId}/conversations`, payload || {}),

  getConversationMessages: (conversationId: string) =>
    apiClient.get<{
      success: boolean;
      data: { conversation: BusinessConversation; messages: BusinessMessage[] };
    }>(`/discover/traveler/conversations/${conversationId}/messages`),

  sendConversationMessage: (
    conversationId: string,
    body: string,
    bookingRequestId?: string,
  ) =>
    apiClient.post<{
      success: boolean;
      data: { conversation: BusinessConversation; message: BusinessMessage };
    }>(`/discover/traveler/conversations/${conversationId}/messages`, {
      body,
      ...(bookingRequestId ? { bookingRequestId } : {}),
    }),
};
