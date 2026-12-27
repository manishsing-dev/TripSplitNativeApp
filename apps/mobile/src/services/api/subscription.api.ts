import apiClient, { ApiResponse } from './client';
import {
  IPlan,
  IUserEntitlements,
  IPlanInput,
} from '../../types/subscription.types';

export const subscriptionApi = {
  // Public & User endpoints
  getPublicPlans: async (): Promise<ApiResponse<IPlan[]>> => {
    return apiClient.get('/subscription/plans');
  },

  getEntitlements: async (): Promise<ApiResponse<IUserEntitlements>> => {
    return apiClient.get('/subscription/entitlements');
  },

  createCheckout: async (
    _planKey: string,
    _billingInterval: 'month' | 'year' = 'month',
    _currency?: string,
    _options?: { successUrl?: string; cancelUrl?: string },
  ): Promise<
    ApiResponse<{
      sessionId: string;
      checkoutUrl: string;
      planKey: string;
      amount: number;
      currency: string;
      orderId?: string;
      keyId?: string;
      provider?: string;
    }>
  > => {
    throw Object.assign(
      new Error('Online subscription purchases are deferred.'),
      {
        code: 'SUBSCRIPTION_CHECKOUT_DEFERRED',
        statusCode: 503,
      },
    );
  },

  simulatePurchase: async (
    _planKey: string,
  ): Promise<ApiResponse<IUserEntitlements>> => {
    throw Object.assign(new Error('Subscription simulation is disabled.'), {
      code: 'SUBSCRIPTION_SIMULATION_DISABLED',
      statusCode: 403,
    });
  },

  cancelSubscription: async (): Promise<ApiResponse<any>> => {
    return apiClient.post('/subscription/cancel');
  },

  // Admin Plan Management endpoints
  adminListPlans: async (): Promise<ApiResponse<IPlan[]>> => {
    return apiClient.get('/admin/plans');
  },

  adminGetPlan: async (id: string): Promise<ApiResponse<IPlan>> => {
    return apiClient.get(`/admin/plans/${id}`);
  },

  adminCreatePlan: async (data: IPlanInput): Promise<ApiResponse<IPlan>> => {
    return apiClient.post('/admin/plans', data);
  },

  adminUpdatePlan: async (
    id: string,
    data: Partial<IPlanInput>,
  ): Promise<ApiResponse<IPlan>> => {
    return apiClient.patch(`/admin/plans/${id}`, data);
  },

  adminArchivePlan: async (
    id: string,
    reason?: string,
  ): Promise<ApiResponse<any>> => {
    return apiClient.post(`/admin/plans/${id}/archive`, { reason });
  },

  adminGetAuditLogs: async (
    limitOrParams: number | { page?: number; limit?: number } = 25,
  ): Promise<ApiResponse<any[]>> => {
    const params =
      typeof limitOrParams === 'number'
        ? { limit: Math.min(50, Math.max(1, limitOrParams)) }
        : {
            page: limitOrParams.page ?? 1,
            limit: Math.min(50, Math.max(1, limitOrParams.limit ?? 25)),
          };
    return apiClient.get('/admin/plans/audit-logs', { params });
  },
};
