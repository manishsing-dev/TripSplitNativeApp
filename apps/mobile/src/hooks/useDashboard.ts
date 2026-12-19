import { toMajorUnits, toMinorUnits } from '../utils/money/money';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  dashboardApi,
  DashboardQueryParams,
} from '../services/api/dashboard.api';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { useAuthStore } from '../stores/auth.store';
import { isTransientOfflineError } from '../utils/networkErrors';
import { queryKeys } from './queryKeys';

async function buildOfflineDashboardData() {
  const localTrips = await tripRepository.getLocalTrips().catch(() => []);
  const nowMs = Date.now();
  const activeTripsList = localTrips.filter(
    t => t.status === 'active' || t.status === 'planning',
  );
  const upcomingTripsList = activeTripsList.filter(
    t => t.startDate && new Date(t.startDate).getTime() > nowMs,
  );
  const completedTripsList = localTrips.filter(t => t.status === 'completed');

  const allRecentExpenses: any[] = [];
  for (const trip of localTrips.slice(0, 50)) {
    const tripExpenses = await expenseRepository
      .getTripExpenses(trip.id)
      .catch(() => []);
    allRecentExpenses.push(...tripExpenses);
  }

  allRecentExpenses.sort(
    (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
  );

  const categoryTotals = new Map<string, Map<string, number>>();
  for (const exp of allRecentExpenses) {
    const useBase = exp.amountBase != null && exp.baseCurrency;
    const currency = String(
      useBase ? exp.baseCurrency : exp.localCurrency || exp.currency || '',
    ).toUpperCase();
    const value = useBase ? exp.amountBase : exp.amountLocal;
    if (!currency || value == null) continue;
    const totals = categoryTotals.get(currency) ?? new Map<string, number>();
    const cat = exp.category || 'other';
    totals.set(cat, (totals.get(cat) ?? 0) + toMinorUnits(value, currency));
    categoryTotals.set(currency, totals);
  }
  const categories = Array.from(categoryTotals).flatMap(
    ([currency, totals]) => {
      const subtotal = Array.from(totals.values()).reduce(
        (sum, n) => sum + n,
        0,
      );
      return Array.from(totals, ([category, minor]) => ({
        category,
        currency,
        totalAmount: toMajorUnits(minor, currency),
        percentage: subtotal > 0 ? Math.round((minor / subtotal) * 100) : 0,
      }));
    },
  );

  const spentByCurrency = Array.from(categoryTotals, ([currency, values]) => ({
    currency,
    total: toMajorUnits(
      Array.from(values.values()).reduce((sum, n) => sum + n, 0),
      currency,
    ),
  }));
  const mapTripCard = (t: any) => ({
    tripId: t.id,
    _id: t.id,
    title: t.title,
    coverImage: t.coverImage,
    startDate: t.startDate,
    endDate: t.endDate,
    status: t.status,
    totalSpent:
      typeof t.totalSpent === 'number'
        ? t.totalSpent
        : toMajorUnits(t.totalSpentMinor ?? 0, t.baseCurrency),
    totalBudget:
      typeof t.totalBudget === 'number'
        ? t.totalBudget
        : toMajorUnits(t.totalBudgetMinor ?? 0, t.baseCurrency),
    baseCurrency: t.baseCurrency || 'INR',
    memberPreviews: Array.isArray(t.memberPreviews) ? t.memberPreviews : [],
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
    upcomingTrips: upcomingTripsList.map(mapTripCard),
    recentlyCompleted: completedTripsList.map(mapTripCard),
    recentExpenses: allRecentExpenses.slice(0, 10),
    pendingActions: [],
    quickStats: {
      totalTrips: localTrips.length,
      activeTripsCount: activeTripsList.length,
      totalExpenses: allRecentExpenses.length,
      spentByCurrency,
      ...(spentByCurrency.length === 1
        ? {
            totalSpentBase: spentByCurrency[0]!.total,
            baseCurrency: spentByCurrency[0]!.currency,
          }
        : {}),
    },
  };
}

type OfflineDashboardPayload = Awaited<
  ReturnType<typeof buildOfflineDashboardData>
>;

async function fetchDashboardWithOfflineFallback<T>(
  fetcher: () => Promise<T>,
  projectOffline: (offline: OfflineDashboardPayload) => T,
): Promise<T> {
  try {
    return await fetcher();
  } catch (error) {
    // Never mask auth/server/timeout errors or empty local caches as zero-balance dashboards
    if (!isTransientOfflineError(error)) {
      throw error;
    }
    const offline = await buildOfflineDashboardData();
    const hasLocalData =
      offline.quickStats.totalTrips > 0 || offline.recentExpenses.length > 0;
    if (!hasLocalData) {
      throw error;
    }
    return projectOffline(offline);
  }
}

function useDashboardAuthEnabled() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const isInitialized = useAuthStore(s => s.isInitialized);
  return isInitialized && isAuthenticated;
}

export function useDashboard(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.full(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getDashboard(filters);
          return response.data;
        },
        offline => offline,
      ),
    staleTime: 30000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardSummary(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.summary(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getSummary(filters);
          return response.data;
        },
        offline => ({ quickStats: offline.quickStats }),
      ),
    staleTime: 30000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardBalances(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.balances(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getBalances(filters);
          return response.data;
        },
        offline => ({ balances: offline.balances }),
      ),
    staleTime: 25000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardTrips(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.trips(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getTrips(filters);
          return response.data;
        },
        offline => ({
          activeTrips: offline.activeTrips,
          upcomingTrips: offline.upcomingTrips,
          recentlyCompleted: offline.recentlyCompleted,
          quickStats: offline.quickStats,
        }),
      ),
    staleTime: 30000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.analytics(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getAnalytics(filters);
          return response.data;
        },
        offline => ({
          monthlyTrend: offline.monthlyTrend,
          categories: offline.categories,
          recentExpenses: offline.recentExpenses,
        }),
      ),
    staleTime: 60000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}

export function useDashboardActions(filters?: DashboardQueryParams) {
  const enabled = useDashboardAuthEnabled();

  return useQuery({
    queryKey: queryKeys.dashboard.actions(filters),
    enabled,
    queryFn: () =>
      fetchDashboardWithOfflineFallback(
        async () => {
          const response = await dashboardApi.getActions(filters);
          return response.data;
        },
        offline => ({ pendingActions: offline.pendingActions }),
      ),
    staleTime: 15000,
    refetchOnWindowFocus: false,
    placeholderData: keepPreviousData,
  });
}
