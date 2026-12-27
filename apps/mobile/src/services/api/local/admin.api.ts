import apiClient from '../client';
import {
  AdminOverview,
  AdminPayoutAccountRecord,
  AdminPayoutBatchRecord,
  AdminReviewReportRow,
  AdminServiceQueueItem,
  AuditLog,
  BookingRequest,
  Business,
  BusinessMedia,
  Campaign,
  DemandInsight,
  LocalPaginationMeta,
  Reservation,
  SupportTicket,
  SupportTicketMessage,
  VendorInvoice,
  VendorProfile,
} from '../../../types/local.types';

export interface AdminListParams {
  page?: number;
  limit?: number;
  status?: string;
  search?: string;
  view?: 'summary' | 'full';
  fields?: string;
}

export type AdminBusinessSection =
  'media' | 'services' | 'offers' | 'verifications' | 'campaigns';

export const localAdminApi = {
  getOverview: () =>
    apiClient.get<{ success: boolean; data: AdminOverview }>('/admin/overview'),

  getBusinesses: (
    pageOrParams: number | AdminListParams = 1,
    status?: string,
  ) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary', status }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: Business[];
      pagination?: LocalPaginationMeta;
    }>('/admin/businesses', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        view: opts.view ?? 'summary',
        ...(opts.status && opts.status !== 'ALL'
          ? { status: opts.status }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
        ...(opts.fields ? { fields: opts.fields } : {}),
      },
    });
  },

  getBusinessById: (id: string, options?: { view?: 'summary' | 'full' }) =>
    apiClient.get<{ success: boolean; data: Business }>(
      `/admin/businesses/${id}`,
      options?.view ? { params: { view: options.view } } : undefined,
    ),

  getBusinessSection: <T = Record<string, unknown>>(
    id: string,
    section: AdminBusinessSection,
    params?: { page?: number; limit?: number },
  ) =>
    apiClient.get<{
      success: boolean;
      data: T[];
      pagination?: LocalPaginationMeta;
    }>(`/admin/businesses/${id}/${section}`, {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
      },
    }),

  verifyBusiness: (
    id: string,
    verificationStatus: 'VERIFIED' | 'REJECTED' | 'REVOKED',
    rejectionReason?: string,
  ) =>
    apiClient.patch<{ success: boolean; data: Business }>(
      `/admin/businesses/${id}/verify`,
      {
        action: verificationStatus === 'VERIFIED' ? 'approve' : 'reject',
        ...(rejectionReason?.trim() ? { reason: rejectionReason.trim() } : {}),
      },
    ),

  getMediaQueue: (params?: {
    page?: number;
    limit?: number;
    status?: string;
    view?: 'summary' | 'full';
  }) =>
    apiClient.get<{
      success: boolean;
      data: BusinessMedia[];
      pagination?: LocalPaginationMeta;
    }>('/admin/media', {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
        view: params?.view ?? 'summary',
        ...(params?.status ? { status: params.status } : {}),
      },
    }),

  reviewMedia: (
    id: string,
    moderationStatus: 'APPROVED' | 'REJECTED' | 'HIDDEN',
    reason?: string,
    expectedStatus?: string,
  ) => {
    const action =
      moderationStatus === 'APPROVED'
        ? 'approve'
        : moderationStatus === 'HIDDEN'
          ? 'hide'
          : 'reject';
    return apiClient.post<{ success: boolean; data?: BusinessMedia }>(
      `/admin/media/${id}/review`,
      {
        action,
        ...(reason?.trim() ? { reason: reason.trim() } : {}),
        ...(expectedStatus ? { expectedStatus } : {}),
      },
    );
  },

  getReviewReports: (
    statusOrParams:
      string | { status?: string; page?: number; limit?: number } = 'pending',
  ) => {
    const isObj = typeof statusOrParams === 'object' && statusOrParams !== null;
    const rawStatus = isObj
      ? (statusOrParams.status ?? 'pending')
      : statusOrParams;
    return apiClient.get<{
      success: boolean;
      data: AdminReviewReportRow[];
      pagination?: LocalPaginationMeta;
    }>('/admin/reviews/reports', {
      params: {
        ...(rawStatus === 'ALL'
          ? { status: 'ALL' }
          : rawStatus
            ? { status: rawStatus.toLowerCase() }
            : {}),
        ...(isObj && statusOrParams.page !== undefined
          ? { page: statusOrParams.page }
          : { page: 1 }),
        ...(isObj && statusOrParams.limit !== undefined
          ? { limit: Math.min(50, Math.max(1, statusOrParams.limit)) }
          : { limit: 20 }),
      },
    });
  },

  getReviewById: (reviewId: string) =>
    apiClient.get<{ success: boolean; data: Record<string, unknown> }>(
      `/admin/reviews/${reviewId}`,
    ),

  dismissReviewReport: (reportId: string) =>
    apiClient.patch<{ success: boolean }>(
      `/admin/reviews/reports/${reportId}/dismiss`,
    ),

  deleteReview: (reviewId: string) =>
    apiClient.delete<{ success: boolean }>(`/admin/reviews/${reviewId}`),

  getVendors: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20 }
        : { page: 1, limit: 20, ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: VendorProfile[];
      pagination?: LocalPaginationMeta;
    }>('/admin/vendors', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        ...(opts.status && opts.status !== 'ALL'
          ? { status: opts.status }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
      },
    });
  },

  suspendVendor: (id: string, reason?: string) =>
    apiClient.patch<{
      success: boolean;
      data?: {
        cascadedBusinessesCount?: number;
        activeReservationsCount?: number;
      };
    }>(`/admin/vendors/${id}/suspend`, {
      action: 'suspend',
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    }),

  reinstateVendor: (id: string, reason?: string) =>
    apiClient.patch<{
      success: boolean;
      data?: { restoredBusinessesCount?: number };
    }>(`/admin/vendors/${id}/reinstate`, {
      action: 'reinstate',
      ...(reason?.trim() ? { reason: reason.trim() } : {}),
    }),

  reviewVerificationDocument: (
    documentId: string,
    data: { status: 'verified' | 'rejected'; rejectionNote?: string },
  ) =>
    apiClient.patch<{ success: boolean; data: Record<string, unknown> }>(
      `/admin/verifications/documents/${documentId}/review`,
      data,
    ),

  getVerificationDocumentSignedUrl: (documentId: string) =>
    apiClient.get<{
      success: boolean;
      data: { signedUrl: string; expiresAt: string; isPrivate: boolean };
    }>(`/admin/verifications/documents/${documentId}/signed-url`),

  getServicesQueue: (params?: {
    page?: number;
    limit?: number;
    status?: string;
    businessId?: string;
    search?: string;
  }) =>
    apiClient.get<{
      success: boolean;
      data: AdminServiceQueueItem[];
      pagination?: LocalPaginationMeta;
    }>('/admin/services', {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
        ...(params?.status ? { status: params.status } : {}),
        ...(params?.businessId ? { businessId: params.businessId } : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
    }),

  reviewService: (
    serviceId: string,
    action: 'approve' | 'reject',
    reason?: string,
  ) =>
    apiClient.patch<{ success: boolean; data: AdminServiceQueueItem }>(
      `/admin/services/${serviceId}/review`,
      {
        action,
        ...(reason ? { reason } : {}),
      },
    ),

  getBookingQueue: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: BookingRequest[];
      pagination?: LocalPaginationMeta;
    }>('/admin/booking-requests', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        view: opts.view ?? 'summary',
        ...(opts.status && opts.status !== 'ALL'
          ? { status: opts.status }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
        ...(opts.fields ? { fields: opts.fields } : {}),
      },
    });
  },

  getBookingById: (id: string) =>
    apiClient.get<{ success: boolean; data: BookingRequest }>(
      `/admin/booking-requests/${id}`,
    ),

  getReservations: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: Reservation[];
      pagination?: LocalPaginationMeta;
    }>('/admin/reservations', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        view: opts.view ?? 'summary',
        ...(opts.status && opts.status !== 'ALL'
          ? { status: opts.status }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
        ...(opts.fields ? { fields: opts.fields } : {}),
      },
    });
  },

  getReservationById: (id: string) =>
    apiClient.get<{ success: boolean; data: Reservation }>(
      `/admin/reservations/${id}`,
    ),

  getCampaigns: (pageOrParams: number | AdminListParams = 1) => {
    const opts: AdminListParams =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20, view: 'summary' }
        : { page: 1, limit: 20, view: 'summary', ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: Campaign[];
      pagination?: LocalPaginationMeta;
    }>('/admin/campaigns', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        view: opts.view ?? 'summary',
        ...(opts.status && opts.status !== 'ALL'
          ? { status: opts.status }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
      },
    });
  },

  reviewCampaign: (
    id: string,
    status: 'active' | 'rejected',
    reason?: string,
  ) => {
    const action = status === 'active' ? 'approve' : 'reject';
    return apiClient.post<{ success: boolean }>(
      `/admin/campaigns/${id}/review`,
      {
        action,
        status,
        reason:
          reason ||
          (action !== 'approve'
            ? 'Campaign violates advertising guidelines.'
            : undefined),
      },
    );
  },

  getAuditLogs: (
    pageOrParams:
      | number
      | { page?: number; limit?: number; action?: string; search?: string } = 1,
  ) => {
    const opts =
      typeof pageOrParams === 'number'
        ? { page: pageOrParams, limit: 20 }
        : { page: 1, limit: 20, ...pageOrParams };
    return apiClient.get<{
      success: boolean;
      data: AuditLog[];
      pagination?: LocalPaginationMeta;
    }>('/admin/local/audit-logs', {
      params: {
        page: opts.page,
        limit: Math.min(50, Math.max(1, opts.limit ?? 20)),
        ...(opts.action && opts.action !== 'ALL'
          ? { action: opts.action }
          : {}),
        ...(opts.search ? { search: opts.search } : {}),
      },
    });
  },

  getDemandInsights: () =>
    apiClient.get<{ success: boolean; data: DemandInsight[] }>(
      '/admin/demand-insights',
    ),

  getPayoutAccounts: (params?: {
    kycStatus?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) =>
    apiClient.get<{
      success: boolean;
      data: AdminPayoutAccountRecord[];
      pagination?: LocalPaginationMeta;
    }>('/admin/payouts/accounts', {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
        ...(params?.kycStatus && params.kycStatus !== 'ALL'
          ? { kycStatus: params.kycStatus }
          : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
    }),

  reviewPayoutAccountKyc: (
    accountId: string,
    data: {
      status: 'VERIFIED' | 'REJECTED';
      payoutsEnabled?: boolean;
      reason?: string;
    },
  ) =>
    apiClient.patch<{ success: boolean; data: AdminPayoutAccountRecord }>(
      `/admin/payouts/accounts/${accountId}/kyc`,
      data,
    ),

  getPayoutBatches: (params?: {
    status?: string;
    vendorAccountId?: string;
    page?: number;
    limit?: number;
  }) =>
    apiClient.get<{
      success: boolean;
      data: AdminPayoutBatchRecord[];
      pagination?: LocalPaginationMeta;
    }>('/admin/payouts/batches', {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
        ...(params?.status && params.status !== 'ALL'
          ? { status: params.status }
          : {}),
        ...(params?.vendorAccountId
          ? { vendorAccountId: params.vendorAccountId }
          : {}),
      },
    }),

  updatePayoutBatchStatus: (
    batchId: string,
    data: {
      status: 'PROCESSING' | 'PAID_OUT' | 'FAILED';
      providerPayoutId?: string;
    },
  ) =>
    apiClient.patch<{ success: boolean; data: AdminPayoutBatchRecord }>(
      `/admin/payouts/batches/${batchId}/status`,
      data,
    ),

  generatePayoutBatchInvoice: (batchId: string) =>
    apiClient.post<{ success: boolean; data: VendorInvoice }>(
      `/admin/payouts/batches/${batchId}/invoice`,
      {},
    ),

  listSupportTickets: (params?: {
    status?: string;
    priority?: string;
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) =>
    apiClient.get<{
      success: boolean;
      data: SupportTicket[];
      pagination?: LocalPaginationMeta;
    }>('/admin/support/tickets', {
      params: {
        page: params?.page ?? 1,
        limit: Math.min(50, Math.max(1, params?.limit ?? 20)),
        ...(params?.status && params.status !== 'ALL'
          ? { status: params.status }
          : {}),
        ...(params?.priority && params.priority !== 'ALL'
          ? { priority: params.priority }
          : {}),
        ...(params?.category && params.category !== 'ALL'
          ? { category: params.category }
          : {}),
        ...(params?.search ? { search: params.search } : {}),
      },
    }),

  getSupportTicketDetail: (ticketId: string) =>
    apiClient.get<{ success: boolean; data: SupportTicket }>(
      `/admin/support/tickets/${ticketId}`,
    ),

  replySupportTicket: (ticketId: string, body: string, isInternal = false) =>
    apiClient.post<{ success: boolean; data: SupportTicketMessage }>(
      `/admin/support/tickets/${ticketId}/messages`,
      { body, isInternal },
    ),

  updateSupportTicketStatus: (
    ticketId: string,
    data: { status: string; resolutionNote?: string },
  ) =>
    apiClient.patch<{ success: boolean; data: SupportTicket }>(
      `/admin/support/tickets/${ticketId}/status`,
      data,
    ),
};
