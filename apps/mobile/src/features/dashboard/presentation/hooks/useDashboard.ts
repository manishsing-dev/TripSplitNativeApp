import { useQuery } from '@tanstack/react-query';
import { dashboardApi } from '../../../../core/api/services/dashboard.api';

export function useDashboard(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', filters],
    queryFn: async () => {
      const response = await dashboardApi.getDashboard(filters);
      return response.data;
    },
    staleTime: 30000,
  });
}

export function useDashboardSummary(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', 'summary', filters],
    queryFn: async () => {
      const response = await dashboardApi.getSummary(filters);
      return response.data;
    },
    staleTime: 30000,
  });
}

export function useDashboardBalances(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', 'balances', filters],
    queryFn: async () => {
      const response = await dashboardApi.getBalances(filters);
      return response.data;
    },
    staleTime: 15000,
  });
}

export function useDashboardTrips(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', 'trips', filters],
    queryFn: async () => {
      const response = await dashboardApi.getTrips(filters);
      return response.data;
    },
    staleTime: 30000,
  });
}

export function useDashboardAnalytics(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', 'analytics', filters],
    queryFn: async () => {
      const response = await dashboardApi.getAnalytics(filters);
      return response.data;
    },
    staleTime: 60000,
  });
}

export function useDashboardActions(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['dashboard', 'actions', filters],
    queryFn: async () => {
      const response = await dashboardApi.getActions(filters);
      return response.data;
    },
    staleTime: 15000,
  });
}
