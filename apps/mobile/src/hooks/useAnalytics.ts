import { useQuery } from '@tanstack/react-query';
import apiClient from '../services/api/client';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { assertSessionEpoch, getSessionEpoch } from '../db/sessionEpoch';
import { isTransientOfflineError } from '../utils/networkErrors';
import { useAuthStore } from '../stores/auth.store';
import { toMajorUnits, toMinorUnits } from '../utils/money/money';

export function useQuickStats() {
  return useQuery({
    queryKey: ['analytics', 'quick-stats'],
    queryFn: async () => {
      try {
        const response = await apiClient.get('/analytics/quick-stats');
        return response.data;
      } catch {
        const localTrips = await tripRepository.getLocalTrips().catch(() => []);
        let totalSpent = 0;
        let expenseCount = 0;
        for (const trip of localTrips) {
          const exps = await expenseRepository
            .getTripExpenses(trip.id)
            .catch(() => []);
          totalSpent += exps.reduce(
            (s: number, e: any) => s + (e.amountBase || 0),
            0,
          );
          expenseCount += exps.length;
        }
        return {
          totalTrips: localTrips.length,
          activeTrips: localTrips.filter(
            t => t.status === 'active' || t.status === 'planning',
          ).length,
          totalSpent,
          totalExpenses: expenseCount,
        };
      }
    },
    staleTime: 30000,
  });
}

export function useUserAnalytics(filters?: Record<string, any>) {
  return useQuery({
    queryKey: ['analytics', 'user', filters],
    queryFn: async () => {
      const epoch = getSessionEpoch();
      try {
        const response = await apiClient.get('/analytics/user', {
          params: filters,
        });
        assertSessionEpoch(epoch);
        if (response.success === false || !response.data?.summary) {
          throw Object.assign(
            new Error('Selected date analytics unavailable'),
            { statusCode: 502 },
          );
        }
        return response.data;
      } catch (error) {
        assertSessionEpoch(epoch);
        if (!isTransientOfflineError(error)) throw error;
        // The server reports the current user's split, not unrelated gross expenses.
        // Offline fallback only covers explicit supported date filters and one
        // verified currency; it cannot manufacture missing conversions/trends.
        if (
          Object.keys(filters || {}).some(
            key => !['groupBy', 'startDate', 'endDate'].includes(key),
          ) ||
          (filters?.groupBy && filters.groupBy !== 'month')
        )
          throw error;
        const start = filters?.startDate
          ? Date.parse(filters.startDate)
          : -Infinity;
        const endDate = filters?.endDate
          ? Date.parse(filters.endDate)
          : Infinity;
        const end = /^\d{4}-\d{2}-\d{2}$/.test(filters?.endDate || '')
          ? endDate + 86400000 - 1
          : endDate;
        if (!(start <= end)) throw error;
        const account = useAuthStore.getState().user;
        const ids = new Set<string>(
          [account?._id, account?.firebaseUid, (account as any)?.id].filter(
            Boolean,
          ),
        );
        if (!ids.size) throw error;
        const localTrips = await tripRepository.getLocalTrips();
        assertSessionEpoch(epoch);
        const categoryMap = new Map<string, { minor: number; count: number }>();
        let currency: string | null = null;
        let totalMinor = 0;
        let totalExpenses = 0;
        for (const trip of localTrips) {
          const expenses = await expenseRepository.getDashboardExpenses(
            trip.id,
            ids,
          );
          assertSessionEpoch(epoch);
          for (const expense of expenses) {
            const time = Date.parse(expense.date);
            if (expense.isArchived || !(time >= start && time <= end)) continue;
            const share = expense.splits?.find(split => ids.has(split.userId));
            if (!share) continue;
            const code = expense.baseCurrency;
            if (
              !/^[A-Z]{3}$/.test(code) ||
              expense.reportCurrency !== code ||
              !Number.isFinite(share.amountBase) ||
              (currency && currency !== code)
            )
              throw error;
            currency = code;
            const amount = toMinorUnits(share.amountBase, code);
            totalMinor += amount;
            totalExpenses++;
            const category = expense.category || 'other';
            const previous = categoryMap.get(category) || {
              minor: 0,
              count: 0,
            };
            categoryMap.set(category, {
              minor: previous.minor + amount,
              count: previous.count + 1,
            });
          }
        }
        assertSessionEpoch(epoch);
        if (!currency || !totalExpenses) throw error;
        const baseCurrency = currency;
        const categories = Array.from(categoryMap, ([category, data]) => ({
          category,
          currency: baseCurrency,
          totalAmount: toMajorUnits(data.minor, baseCurrency),
          count: data.count,
          percentage:
            totalMinor > 0 ? Math.round((data.minor / totalMinor) * 100) : 0,
        }));
        return {
          summary: {
            totalSpent: toMajorUnits(totalMinor, baseCurrency),
            totalExpenses,
            baseCurrency,
          },
          categories,
          offlineSnapshot: true,
          monthlySpending: [],
          dailySpending: [],
          tripBreakdown: [],
        };
      }
    },
    staleTime: 60000,
  });
}

export function useTripAnalytics(
  tripId: string,
  filters?: Record<string, any>,
) {
  return useQuery({
    queryKey: ['analytics', 'trip', tripId, filters],
    queryFn: async () => {
      try {
        const response = await apiClient.get(`/analytics/trip/${tripId}`, {
          params: filters,
        });
        return response.data;
      } catch {
        const localTrip = await tripRepository.getLocalTripById(tripId);
        const exps = await expenseRepository.getTripExpenses(tripId);
        let totalSpent = 0;
        const catMap: Record<string, number> = {};
        for (const exp of exps) {
          const amt = exp.amountBase || exp.amountLocal || 0;
          totalSpent += amt;
          const c = exp.category || 'other';
          catMap[c] = (catMap[c] || 0) + amt;
        }
        const categoryBreakdown = Object.entries(catMap).map(
          ([category, amount]) => ({
            category,
            amount,
            percentage:
              totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0,
          }),
        );
        return {
          tripId,
          totalSpent,
          budget: (localTrip?.totalBudgetMinor || 0) / 100,
          categoryBreakdown,
          expenseCount: exps.length,
        };
      }
    },
    enabled: !!tripId,
    staleTime: 30000,
  });
}

export function useYearlySummary(year: number) {
  return useQuery({
    queryKey: ['analytics', 'yearly', year],
    queryFn: async () => {
      try {
        const response = await apiClient.get(`/analytics/yearly/${year}`);
        return response.data;
      } catch {
        const localTrips = await tripRepository.getLocalTrips().catch(() => []);
        const currentYearTrips = localTrips.filter(t => {
          const d = t.startDate ? new Date(t.startDate).getFullYear() : null;
          return d === year;
        });
        const totalSpent = currentYearTrips.reduce(
          (s, t) => s + (t.totalSpentMinor || 0) / 100,
          0,
        );
        return {
          year,
          totalSpent,
          totalTrips: currentYearTrips.length,
          monthlyBreakdown: [],
          categories: [],
        };
      }
    },
    staleTime: 300000,
  });
}
