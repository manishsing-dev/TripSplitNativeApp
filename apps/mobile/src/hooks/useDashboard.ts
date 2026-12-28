import {
  getTripRevocationRevision,
  onTripRevocation,
} from '../db/tripRevocation';
import {
  assertSessionEpoch,
  getSessionEpoch,
  onSyncAccountChange,
} from '../db/sessionEpoch';
import { getLocalDatabase } from '../db';
import { toMajorUnits, toMinorUnits } from '../utils/money/money';
import { useQuery } from '@tanstack/react-query';
import {
  dashboardApi,
  DashboardQueryParams,
} from '../services/api/dashboard.api';
import { tripRepository } from '../repositories/trip.repository';
import { expenseRepository } from '../repositories/expense.repository';
import { useAuthStore } from '../stores/auth.store';
import { isTransientOfflineError } from '../utils/networkErrors';
import { queryKeys } from './queryKeys';
import {
  useCollaborationScope,
  currentCollaborationScope,
} from './useCollaborationScope';
import { sameNotificationScope } from '../utils/notificationReview';

type ReportExpense = Awaited<
  ReturnType<typeof expenseRepository.getDashboardExpenses>
>[number];

function offlineExpenseFilter(filters: DashboardQueryParams) {
  const type = String(filters.type ?? 'default')
    .trim()
    .toLowerCase();
  const currency = String(filters.currency ?? '')
    .trim()
    .toUpperCase();
  const start = filters.startDate
    ? Date.parse(String(filters.startDate))
    : -Infinity;
  const end = filters.endDate ? Date.parse(String(filters.endDate)) : Infinity;
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(String(filters.endDate));
  const through = dateOnly ? end + 86400000 - 1 : end;
  if (
    !(start <= through) ||
    ![
      '',
      'all',
      'default',
      'settled',
      'pending',
      'unsettled',
      'you_owe',
      'you_paid',
    ].includes(type)
  ) {
    throw new Error('Unsupported offline dashboard filter');
  }
  const user = useAuthStore.getState().user;
  const ids = new Set(
    [
      user?._id,
      user?.firebaseUid,
      user && 'id' in user ? user.id : null,
    ].filter((id): id is string => typeof id === 'string' && !!id),
  );
  if (!ids.size) throw new Error('Dashboard requires a signed-in user');
  const matches = (expense: ReportExpense) => {
    if (
      expense.isArchived ||
      (currency &&
        (expense.reportCurrency ?? expense.baseCurrency)?.toUpperCase() !==
          currency)
    )
      return false;
    if (filters.startDate || filters.endDate) {
      const date = Date.parse(expense.date);
      if (!(date >= start && date <= through)) return false;
    }
    const payer = ids.has(expense.paidBy);
    if (type === 'you_paid') return payer;
    const share = expense.splits?.find(split => ids.has(split.userId));
    if (type === 'you_owe') return !payer && share?.isPaid === false;
    if (!payer && !share) return false;
    if (type === 'settled') return expense.isSettled;
    if (type === 'pending' || type === 'unsettled') return !expense.isSettled;
    return true;
  };
  return { matches, ids };
}

async function buildOfflineDashboardData(
  epoch: number,
  filters: DashboardQueryParams = {},
) {
  function checkOwner() {
    if (epoch !== getSessionEpoch())
      throw new Error('Dashboard account changed');
  }
  checkOwner();
  const { matches, ids } = offlineExpenseFilter(filters);
  const localTrips = (await tripRepository.getLocalTrips()).filter(
    trip =>
      (!filters.tripId || trip.id === filters.tripId) &&
      (!filters.tripStatus || trip.status === filters.tripStatus),
  );
  checkOwner();
  const lastSync = await getLocalDatabase().getSyncMetadata(
    'last_sync_timestamp',
  );
  checkOwner();
  const nowMs = Date.now();
  const activeTripsList = localTrips.filter(
    t => t.status === 'active' || t.status === 'planning',
  );
  const upcomingTripsList = activeTripsList.filter(
    t => t.startDate && new Date(t.startDate).getTime() > nowMs,
  );
  const completedTripsList = localTrips.filter(t => t.status === 'completed');

  const recentExpenses: ReportExpense[] = [];
  const categoryTotals = new Map<string, Map<string, number>>();
  let totalExpenses = 0;
  for (const trip of localTrips) {
    const tripExpenses = (
      await expenseRepository.getDashboardExpenses(trip.id, ids)
    ).filter(matches);
    checkOwner();
    totalExpenses += tripExpenses.length;
    // Each trip is newest first. Keep only candidates for the global top ten.
    recentExpenses.push(...tripExpenses.slice(0, 10));
    recentExpenses.sort(
      (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
    );
    recentExpenses.splice(10);
    for (const exp of tripExpenses) {
      const useBase = exp.amountBase != null && exp.baseCurrency;
      const currency = String(
        exp.reportCurrency ??
          (useBase ? exp.baseCurrency : exp.localCurrency || ''),
      ).toUpperCase();
      const value =
        exp.reportAmount ?? (useBase ? exp.amountBase : exp.amountLocal);
      if (!currency || value == null) continue;
      const totals = categoryTotals.get(currency) ?? new Map<string, number>();
      const cat = exp.category || 'other';
      totals.set(cat, (totals.get(cat) ?? 0) + toMinorUnits(value, currency));
      categoryTotals.set(currency, totals);
    }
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
    balances: null,
    localCoverage: {
      trips: localTrips.length,
      lastSync:
        lastSync && Number.isFinite(Date.parse(lastSync)) ? lastSync : null,
    },
    monthlyTrend: [],
    categories,
    activeTrips: activeTripsList.map(mapTripCard),
    upcomingTrips: upcomingTripsList.map(mapTripCard),
    recentlyCompleted: completedTripsList.map(mapTripCard),
    recentExpenses,
    pendingActions: [],
    quickStats: {
      totalTrips: localTrips.length,
      activeTripsCount: activeTripsList.length,
      totalExpenses,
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

const OFFLINE_SNAPSHOT_TTL_MS = 2000;
const offlineSnapshotCache = new Map<
  string,
  {
    epoch: number;
    createdAt: number;
    promise: Promise<OfflineDashboardPayload>;
  }
>();
let accountResetBound = false;

export function clearOfflineDashboardSnapshotCache(): void {
  offlineSnapshotCache.clear();
}

function getOfflineSnapshotKey(
  epoch: number,
  filters: DashboardQueryParams = {},
): string {
  const user = useAuthStore.getState().user;
  const userIds = [
    user?._id,
    user?.firebaseUid,
    user && 'id' in user ? user.id : null,
  ]
    .filter((id): id is string => typeof id === 'string' && !!id)
    .sort();
  const { region, regionRevision } = currentCollaborationScope();
  return JSON.stringify([
    epoch,
    userIds,
    region,
    regionRevision,
    filters.tripId ?? '',
    filters.tripStatus ?? '',
    String(filters.type ?? 'default')
      .trim()
      .toLowerCase(),
    String(filters.currency ?? '')
      .trim()
      .toUpperCase(),
    String(filters.startDate ?? ''),
    String(filters.endDate ?? ''),
  ]);
}

function getOfflineDashboardSnapshot(
  epoch: number,
  filters?: DashboardQueryParams,
): Promise<OfflineDashboardPayload> {
  if (!accountResetBound && typeof onSyncAccountChange === 'function') {
    accountResetBound = true;
    onSyncAccountChange(clearOfflineDashboardSnapshotCache);
    onTripRevocation(clearOfflineDashboardSnapshotCache);
  }
  const now = Date.now();
  const key = getOfflineSnapshotKey(epoch, filters);
  const cached = offlineSnapshotCache.get(key);
  if (
    cached &&
    cached.epoch === epoch &&
    now - cached.createdAt < OFFLINE_SNAPSHOT_TTL_MS
  ) {
    return cached.promise;
  }
  // Evict stale entries before creating a fresh snapshot promise.
  for (const [entryKey, entry] of offlineSnapshotCache) {
    if (
      entry.epoch !== epoch ||
      now - entry.createdAt >= OFFLINE_SNAPSHOT_TTL_MS
    ) {
      offlineSnapshotCache.delete(entryKey);
    }
  }
  const promise = buildOfflineDashboardData(epoch, filters);
  offlineSnapshotCache.set(key, { epoch, createdAt: now, promise });
  promise.catch(() => {
    if (offlineSnapshotCache.get(key)?.promise === promise) {
      offlineSnapshotCache.delete(key);
    }
  });
  return promise;
}

async function fetchDashboardWithOfflineFallback<T>(
  filters: DashboardQueryParams | undefined,
  fetcher: () => Promise<T>,
  projectOffline: (offline: OfflineDashboardPayload) => T,
): Promise<T> {
  const epoch = getSessionEpoch();
  const accessRevision = getTripRevocationRevision();
  const assertAccess = () => {
    assertSessionEpoch(epoch);
    if (accessRevision !== getTripRevocationRevision())
      throw new Error('Trip access changed during dashboard request');
  };
  try {
    const result = await fetcher();
    assertAccess();
    return result;
  } catch (error) {
    // Never mask auth/server/timeout errors or empty local caches as zero-balance dashboards
    if (
      epoch !== getSessionEpoch() ||
      accessRevision !== getTripRevocationRevision() ||
      !isTransientOfflineError(error)
    ) {
      throw error;
    }
    const offline = await getOfflineDashboardSnapshot(epoch, filters);
    assertAccess();
    const hasLocalData =
      offline.quickStats.totalTrips > 0 || offline.recentExpenses.length > 0;
    if (!hasLocalData) {
      throw error;
    }
    const projected = projectOffline(offline);
    assertAccess();
    return projected;
  }
}

function verifiedDashboardPayload(response: any, field: string) {
  const data = response?.data;
  if (
    response?.success !== true ||
    !data ||
    typeof data !== 'object' ||
    !Object.prototype.hasOwnProperty.call(data, field)
  ) {
    throw Object.assign(new Error('Dashboard response unavailable'), {
      statusCode: 502,
    });
  }
  const value = data[field];
  if (
    (field === 'quickStats' &&
      (!value ||
        !Number.isSafeInteger(value.totalTrips) ||
        value.totalTrips < 0)) ||
    (['activeTrips', 'categories', 'pendingActions'].includes(field) &&
      !Array.isArray(value))
  ) {
    throw Object.assign(new Error('Dashboard response unavailable'), {
      statusCode: 502,
    });
  }
  return data;
}

function useDashboardAuthEnabled() {
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const isInitialized = useAuthStore(s => s.isInitialized);
  return isInitialized && isAuthenticated;
}

/** A scoped live/offline dashboard query. The existing offline fallback remains
 * epoch/revocation guarded; account and region are also in the cache identity. */
function useScopedDashboardQuery<T>(
  key: readonly unknown[],
  filters: DashboardQueryParams | undefined,
  fetcher: () => Promise<T>,
  projectOffline: (offline: OfflineDashboardPayload) => T,
  staleTime: number,
) {
  const scope = useCollaborationScope(),
    enabled = useDashboardAuthEnabled() && scope.userId !== 'anon';
  const queryKey = [...key, scope] as const;
  const query = useQuery({
    queryKey,
    enabled,
    staleTime,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const data = await fetchDashboardWithOfflineFallback(
        filters,
        fetcher,
        projectOffline,
      );
      if (!sameNotificationScope(scope, currentCollaborationScope()))
        throw new Error('Account or region changed.');
      return data;
    },
  });
  return {
    ...query,
    scope,
    queryKey,
    data:
      enabled &&
      sameNotificationScope(scope, currentCollaborationScope()) &&
      query.isSuccess &&
      !query.isError
        ? query.data
        : undefined,
  };
}
export function useDashboard(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.full(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getDashboard(filters),
        'quickStats',
      ),
    offline => offline,
    30_000,
  );
}
export function useDashboardSummary(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.summary(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getSummary(filters),
        'quickStats',
      ),
    offline => ({ quickStats: offline.quickStats }),
    30_000,
  );
}
export function useDashboardBalances(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.balances(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getBalances(filters),
        'balances',
      ),
    offline => ({ balances: offline.balances }),
    25_000,
  );
}
export function useDashboardTrips(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.trips(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getTrips(filters),
        'activeTrips',
      ),
    offline => ({
      activeTrips: offline.activeTrips,
      upcomingTrips: offline.upcomingTrips,
      recentlyCompleted: offline.recentlyCompleted,
      quickStats: offline.quickStats,
    }),
    30_000,
  );
}
export function useDashboardAnalytics(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.analytics(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getAnalytics(filters),
        'categories',
      ),
    offline => ({
      monthlyTrend: offline.monthlyTrend,
      categories: offline.categories,
      recentExpenses: offline.recentExpenses,
    }),
    60_000,
  );
}
export function useDashboardActions(filters?: DashboardQueryParams) {
  return useScopedDashboardQuery(
    queryKeys.dashboard.actions(filters),
    filters,
    async () =>
      verifiedDashboardPayload(
        await dashboardApi.getActions(filters),
        'pendingActions',
      ),
    offline => ({ pendingActions: offline.pendingActions }),
    15_000,
  );
}
