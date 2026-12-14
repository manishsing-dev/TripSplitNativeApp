import apiClient from './client';

export interface DashboardQueryParams {
  sections?: string;
  refresh?: '1' | 'true' | boolean;
  tripStatus?: string;
  [key: string]: unknown;
}

export const dashboardApi = {
  getDashboard: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard', { params }),
  getSummary: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard/summary', { params }),
  getBalances: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard/balances', { params }),
  getTrips: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard/trips', { params }),
  getAnalytics: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard/analytics', { params }),
  getActions: (params?: DashboardQueryParams) =>
    apiClient.get('/dashboard/actions', { params }),
};
