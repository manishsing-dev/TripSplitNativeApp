import { useQuery } from '@tanstack/react-query';
import {
  dashboardApi,
  DashboardQueryParams,
} from '../services/api/dashboard.api';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';

async function buildOfflineDashboardData() {
  const localTrips = await tripRepository.getLocalTrips().catch(() => []);
  const activeTripsList = localTrips.filter(
    t => t.status === 'active' || t.status === 'planning',
  );
  const completedTripsList = localTrips.filter(t => t.status === 'completed');

  const allRecentExpenses: any[] = [];
  for (const trip of localTrips.slice(0, 5)) {
    const tripExpenses = await expenseRepository
      .getTripExpenses(trip.id)
      .catch(() => []);
    allRecentExpenses.push(...tripExpenses);
  }

  allRecentExpenses.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  const categoryTotals: Record<string, number> = {};
  let grandTotalSpent = 0;
  for (const exp of allRecentExpenses) {
    const cat = exp.category || 'other';
    const amt = exp.amountBase || exp.amountLocal || 0;
    categoryTotals[cat] = (categoryTotals[cat] || 0) + amt;
    grandTotalSpent += amt;
  }

  const categories = Object.entries(categoryTotals).map(([cat, total]) => ({
    category: cat,
    totalAmount: total,
    percentage:
      grandTotalSpent > 0 ? Math.round((total / grandTotalSpent) * 100) : 0,
  }));

  const mapTripCard = (t: any) => ({
    tripId: t.id,
    _id: t.id,
    title: t.title,
    coverImage: t.coverImage,
    startDate: t.startDate,
    endDate: t.endDate,
    status: t.status,
    totalSpent: (t.totalSpentMinor || 0) / 100,
    totalBudget: (t.totalBudgetMinor || 0) / 100,
    baseCurrency: t.baseCurrency || 'INR',
    memberPreviews: [],
  });

  return {
    balances: {
      totalOwed: 0,
      totalLent: 0,
      netBalance: 0,
      baseCurrency: localTrips[0]?.baseCurrency || 'INR',
    },
    monthlyTrend: [],
    categories,
    activeTrips: activeTripsList.map(mapTripCard),
    recentlyCompleted: completedTripsList.map(mapTripCard),
    recentExpenses: allRecentExpenses.slice(0, 10),
    pendingActions: [],
    quickStats: {
      totalTrips: localTrips.length,
      activeTripsCount: activeTripsList.length,
      totalSpentBase: grandTotalSpent,
    },
  };
}

export function useDashboard(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getDashboard(filters);
        return response.data;
      } catch {
        return buildOfflineDashboardData();
      }
    },
    staleTime: 30000,
  });
}

export function useDashboardSummary(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', 'summary', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getSummary(filters);
        return response.data;
      } catch {
        const offline = await buildOfflineDashboardData();
        return { quickStats: offline.quickStats };
      }
    },
    staleTime: 30000,
  });
}

export function useDashboardBalances(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', 'balances', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getBalances(filters);
        return response.data;
      } catch {
        const offline = await buildOfflineDashboardData();
        return { balances: offline.balances };
      }
    },
    staleTime: 15000,
  });
}

export function useDashboardTrips(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', 'trips', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getTrips(filters);
        return response.data;
      } catch {
        const offline = await buildOfflineDashboardData();
        return {
          activeTrips: offline.activeTrips,
          recentlyCompleted: offline.recentlyCompleted,
          quickStats: offline.quickStats,
        };
      }
    },
    staleTime: 30000,
  });
}

export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', 'analytics', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getAnalytics(filters);
        return response.data;
      } catch {
        const offline = await buildOfflineDashboardData();
        return {
          monthlyTrend: offline.monthlyTrend,
          categories: offline.categories,
          recentExpenses: offline.recentExpenses,
        };
      }
    },
    staleTime: 60000,
  });
}

export function useDashboardActions(filters?: DashboardQueryParams) {
  return useQuery({
    queryKey: ['dashboard', 'actions', filters],
    queryFn: async () => {
      try {
        const response = await dashboardApi.getActions(filters);
        return response.data;
      } catch {
        const offline = await buildOfflineDashboardData();
        return { pendingActions: offline.pendingActions };
      }
    },
    staleTime: 15000,
  });
}
