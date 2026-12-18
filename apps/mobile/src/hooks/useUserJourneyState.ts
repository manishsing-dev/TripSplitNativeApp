import { useMemo, useCallback, useState } from 'react';
import { useAuthStore } from '../stores/auth.store';
import { useDashboard } from './useDashboard';
import { storage } from '../utils/storage';

export type UserJourneyState =
  | 'NEW_USER'
  | 'NEW_USER_JOINED_TRIP'
  | 'NEW_USER_CREATED_TRIP'
  | 'ACTIVE_USER'
  | 'RETURNING_USER';

export interface ChecklistItem {
  id: string;
  title: string;
  subtitle: string;
  completed: boolean;
  route?: string;
  actionKey?: string;
  icon: string;
}

export interface UserJourneyInfo {
  state: UserJourneyState;
  isNewUser: boolean;
  isReturningUser: boolean;
  isActiveUser: boolean;
  isLoading: boolean;
  isError: boolean;
  hasTrips: boolean;
  hasExpenses: boolean;
  hasSettlements: boolean;
  joinedTrip: any | null;
  createdTrip: any | null;
  checklist: ChecklistItem[];
  completedCount: number;
  totalChecklistCount: number;
  progressPercent: number;
  dismissOnboarding: () => void;
  resetOnboarding: () => void;
}

const CONSOLIDATED_DASHBOARD_PARAMS = {
  sections: 'balances,trips,analytics,actions',
} as const;

/**
 * Hook to classify user journey stage dynamically from the shared consolidated
 * dashboard query and user stats without firing duplicate trip list requests
 * or flashing NewUserDashboard while loading/failing.
 */
export function useUserJourneyState(): UserJourneyInfo {
  const user = useAuthStore(s => s.user);
  const isAuthenticated = useAuthStore(s => s.isAuthenticated);
  const isInitialized = useAuthStore(s => s.isInitialized);
  const dashboardQuery = useDashboard(CONSOLIDATED_DASHBOARD_PARAMS);

  const userId =
    user?._id ||
    user?.firebaseUid ||
    (user && 'id' in user && typeof user.id === 'string' ? user.id : undefined);
  const dismissKey = userId
    ? `dismiss_onboarding:${String(userId)}`
    : 'dismiss_onboarding';
  const [dismissOverride, setDismissOverride] = useState<{
    key: string;
    value: boolean;
  } | null>(null);

  const dismissOnboarding = useCallback(() => {
    storage.setBoolean(dismissKey, true);
    storage.setBoolean('dismiss_onboarding', true);
    setDismissOverride({ key: dismissKey, value: true });
  }, [dismissKey]);

  const resetOnboarding = useCallback(() => {
    storage.delete(dismissKey);
    storage.delete('dismiss_onboarding');
    setDismissOverride({ key: dismissKey, value: false });
  }, [dismissKey]);

  return useMemo(() => {
    const dashboardData = dashboardQuery.data;
    const dData = (dashboardData as any)?.data || dashboardData || {};
    const quickStats = dData?.quickStats || {};
    const dActiveTrips = Array.isArray(dData?.activeTrips)
      ? dData.activeTrips
      : [];
    const dUpcomingTrips = Array.isArray(dData?.upcomingTrips)
      ? dData.upcomingTrips
      : [];
    const dCompletedTrips = Array.isArray(dData?.recentlyCompleted)
      ? dData.recentlyCompleted
      : Array.isArray(dData?.completedTrips)
        ? dData.completedTrips
        : [];
    const dAllTrips = [...dActiveTrips, ...dUpcomingTrips, ...dCompletedTrips];

    const trips: any[] = dAllTrips;
    const recentExpenses = Array.isArray(dData?.recentExpenses)
      ? dData.recentExpenses
      : [];
    const balances = dData?.balances || {};
    const totalOwed = Number(balances?.totalOwed || 0);
    const totalLent = Number(balances?.totalLent || 0);
    const netBalance = Number(balances?.netBalance || 0);
    const pendingSettlements = Array.isArray(dData?.pendingSettlements)
      ? dData.pendingSettlements
      : [];

    const tripsCount = Math.max(
      trips.length,
      Number(quickStats?.totalTrips || 0),
      Number(quickStats?.activeTripsCount || 0),
      Number(dData?.totalTripsCount || 0),
    );
    const userStatsSpent =
      user?.stats &&
      'totalSpent' in user.stats &&
      typeof user.stats.totalSpent === 'number'
        ? user.stats.totalSpent
        : 0;
    const hasSpendAmount =
      Number(quickStats?.totalSpentBase || 0) > 0 || userStatsSpent > 0;
    const totalUserExpenses = Math.max(
      Number(user?.stats?.totalExpenses || 0),
      Number(quickStats?.totalExpenses || 0),
      recentExpenses.length,
      Number(dData?.thisMonthStats?.[0]?.count || 0),
      hasSpendAmount ? 1 : 0,
    );

    const hasTrips = tripsCount > 0;
    const hasExpenses = totalUserExpenses > 0;
    const hasSettlements =
      Number(user?.stats?.totalSettled || 0) > 0 ||
      Math.abs(netBalance) > 0 ||
      totalOwed > 0 ||
      totalLent > 0 ||
      pendingSettlements.length > 0;

    const isWaitingInitialAuth = !isInitialized;
    const isInitialDashboardLoading =
      isAuthenticated && !dashboardData && dashboardQuery.isLoading;
    const isInitialDashboardError =
      isAuthenticated && !dashboardData && dashboardQuery.isError;

    // Detect newest trip and ownership
    const newestTrip = trips.length > 0 ? trips[0] : null;
    const isNewestTripOwner = newestTrip
      ? String(
          newestTrip.createdBy?._id ||
            newestTrip.createdBy?.id ||
            newestTrip.createdBy ||
            newestTrip.adminId ||
            '',
        ) === String(userId || '') ||
        newestTrip.myRole === 'owner' ||
        newestTrip.role === 'owner' ||
        (!newestTrip.createdBy && !newestTrip.myRole)
      : false;

    // Determine state
    let state: UserJourneyState = 'NEW_USER';

    if (!hasTrips && !hasExpenses) {
      state = 'NEW_USER';
    } else if (hasTrips && !hasExpenses) {
      state = isNewestTripOwner
        ? 'NEW_USER_CREATED_TRIP'
        : 'NEW_USER_JOINED_TRIP';
    } else if (
      hasTrips &&
      hasExpenses &&
      (tripsCount > 1 || totalUserExpenses >= 2 || hasSettlements)
    ) {
      state = 'ACTIVE_USER';
    } else if (hasTrips && hasExpenses) {
      state = 'RETURNING_USER';
    }

    const hasCreatedOrJoinedTrip = hasTrips;
    const hasAddedExpense = hasExpenses;
    const hasInvitedFriends =
      (user?.friendIds && user.friendIds.length > 0) ||
      trips.some((t: any) => {
        const mCount =
          t.memberCount ||
          (Array.isArray(t.members) ? t.members.length : 0) ||
          (Array.isArray(t.memberPreviews) ? t.memberPreviews.length : 0);
        return mCount > 1;
      }) ||
      Boolean(storage.getBoolean('crew_invited'));

    const hasCheckedBalances =
      Boolean(storage.getBoolean('balances_checked')) ||
      hasSettlements ||
      totalOwed > 0 ||
      totalLent > 0;

    const checklistTripRoute = newestTrip
      ? `/(app)/trips/${newestTrip._id || newestTrip.tripId || newestTrip.id}`
      : '/create-trip';

    const checklist: ChecklistItem[] = [
      {
        id: 'account_created',
        title: 'Create your account',
        subtitle: 'Account verified and ready to split',
        completed: true,
        icon: 'circle-check',
      },
      {
        id: 'create_or_join_trip',
        title: 'Create or join your first trip',
        subtitle: 'Keep your crew and shared costs in one place',
        completed: hasCreatedOrJoinedTrip,
        route: hasCreatedOrJoinedTrip ? checklistTripRoute : '/create-trip',
        icon: 'map-pin',
      },
      {
        id: 'invite_crew',
        title: 'Invite your travel crew',
        subtitle: 'Share your 8-character trip invite code',
        completed: Boolean(hasInvitedFriends),
        route: checklistTripRoute,
        icon: 'users',
      },
      {
        id: 'add_first_expense',
        title: 'Add your first expense',
        subtitle: 'Split dinner, hotels, or gas in seconds',
        completed: hasAddedExpense,
        route: checklistTripRoute,
        icon: 'receipt',
      },
      {
        id: 'check_balances',
        title: 'Check who owes whom',
        subtitle: 'See smart simplified debt balances',
        completed: Boolean(hasCheckedBalances),
        route: '/(app)/settlements',
        icon: 'arrow-left-right',
      },
    ];

    const completedCount = checklist.filter(item => item.completed).length;
    const totalChecklistCount = checklist.length;
    const progressPercent = Math.round(
      (completedCount / totalChecklistCount) * 100,
    );

    const isDismissed =
      dismissOverride?.key === dismissKey
        ? dismissOverride.value
        : Boolean(
            storage.getBoolean(dismissKey) ||
            storage.getBoolean('dismiss_onboarding'),
          );

    // Never classify loading or failed dashboard states as a new user
    const canEvaluateOnboarding =
      !isWaitingInitialAuth &&
      !isInitialDashboardLoading &&
      !isInitialDashboardError &&
      Boolean(dashboardData);

    const isNewUser =
      canEvaluateOnboarding &&
      !isDismissed &&
      !hasExpenses &&
      !hasSettlements &&
      (!hasTrips ||
        (!hasInvitedFriends && state === 'NEW_USER_CREATED_TRIP') ||
        state === 'NEW_USER_JOINED_TRIP');

    const isReturningUser = state === 'RETURNING_USER';
    const isActiveUser =
      state === 'ACTIVE_USER' ||
      (!isNewUser && (hasTrips || hasExpenses || hasSettlements));

    return {
      state,
      isNewUser,
      isReturningUser,
      isActiveUser,
      isLoading: isWaitingInitialAuth || isInitialDashboardLoading,
      isError: isInitialDashboardError,
      hasTrips,
      hasExpenses,
      hasSettlements,
      joinedTrip: state === 'NEW_USER_JOINED_TRIP' ? newestTrip : null,
      createdTrip: state === 'NEW_USER_CREATED_TRIP' ? newestTrip : null,
      checklist,
      completedCount,
      totalChecklistCount,
      progressPercent,
      dismissOnboarding,
      resetOnboarding,
    };
  }, [
    user,
    userId,
    dismissKey,
    dismissOverride,
    isAuthenticated,
    isInitialized,
    dashboardQuery.data,
    dashboardQuery.isLoading,
    dashboardQuery.isError,
    dismissOnboarding,
    resetOnboarding,
  ]);
}
