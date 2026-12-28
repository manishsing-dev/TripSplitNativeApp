import React, { useMemo } from 'react';
import {
  NavigationContainer,
  DefaultTheme,
  DarkTheme,
  LinkingOptions,
} from '@react-navigation/native';
import { flushPendingNavigations, navigationRef } from './navigationRef';
import { useAuthSession } from '@/features/authentication/presentation/hooks/AuthSessionProvider';
import { GuestNavigator } from './GuestNavigator';
import { AuthenticatedNavigator } from './AuthenticatedNavigator';
import { View, StyleSheet, StatusBar } from 'react-native';
import { useTheme } from '@tripsplit/design-system';
import GlobalLoader from '../components/common/GlobalLoader';
import { GlobalBackground } from '../components/ui/GlobalBackground';

import { useAuthStore } from '@/state/auth.store';

const linking: LinkingOptions<any> = {
  prefixes: [
    'wakeru://',
    'tripsplit://',
    'https://wakeru.net',
    'https://www.wakeru.net',
  ],
  config: {
    screens: {
      Tabs: {
        screens: {
          Home: 'home',
          TripsTab: 'trips',
          ExpensesTab: 'expenses',
          FinanceTab: 'finance',
          NotificationsTab: 'notifications',
          ProfileTab: 'profile',
        },
      },
      AllTrips: 'trips/all',
      TripDetails: 'trips/:id',
      TripExpenses: 'trips/:id/expenses',
      AddExpense: 'trips/:id/add-expense',
      EditExpense: 'trips/:id/edit-expense',
      AddStop: 'trips/:id/add-stop',
      EditStop: 'trips/:id/edit-stop',
      TripStopDetails: 'trips/:id/stops/:stopId',
      TripStopsReorder: 'trips/:id/stops/reorder',
      TripAnalytics: 'trips/:id/analytics',
      TripInsights: 'trips/:id/insights',
      TripLeaderboard: 'trips/:id/leaderboard',
      TripMap: 'trips/:id/map',
      TripSettings: 'trips/:id/settings',
      TripStory: 'trips/:id/story',
      TripSummary: 'trips/:id/summary',
      TripJoin: 'trips/join',
      CommunityPlans: 'community',
      CommunityBlueprintDetail: 'blueprint/:slug',
      ExpenseCreate: 'expenses/create',
      TravelSearch: 'search',
      ExpenseDetails: 'expenses/:id',
      SettlementsList: 'settlements',
      SettlementDetails: 'settlements/:tripId',
      Reminders: 'reminders',
      Requests: 'requests',
      Friends: 'friends',
      ProfileDashboard: 'profile/dashboard',
      ProfileEdit: 'profile/edit',
      ChangePassword: 'profile/change-password',
      TwoFactorSettings: 'profile/two-factor',
      SetPassword: 'set-password',
      Reviews: 'profile/reviews',
      ReviewDetail: 'profile/review-detail',
      Feedback: 'profile/feedback',
      VendorHub: 'vendor',
      BusinessTabs: 'business',
      VendorPayouts: 'vendor/payouts',
      VendorOrganization: 'vendor/organization',
      BusinessConversationThread: 'vendor/inbox/:id',
      VendorBusinessCreate: 'vendor/business/create',
      VendorBusinessManage: 'vendor/business/:id',
      AdminBusinesses: 'admin/businesses',
      AdminPlans: 'admin/plans',
      AdminPlanDetail: 'admin/plans/:id',
      Bookings: 'bookings',
      BookingDetail: 'bookings/:id',
      ReservationDetail: 'reservations/:id',
      Explore: 'explore',
      BusinessDetail: 'explore/business/:id',
      OrganizationPortfolio: 'explore/org/:slug',
      CompareBusinesses: 'explore/compare',
    },
  },
};

export function RootNavigator() {
  const { isHydrated, session } = useAuthSession();
  const { isAuthenticated, isInitialized, initialize } = useAuthStore();
  const theme = useTheme();

  console.log(
    '>>> [BOOT] RootNavigator rendering, isHydrated:',
    isHydrated,
    'isInitialized:',
    isInitialized,
    'session:',
    !!session,
    'isAuthenticated:',
    isAuthenticated,
  );

  const navTheme = useMemo(() => {
    const base = theme.isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      dark: theme.isDark,
      colors: {
        ...base.colors,
        primary: theme.colors.accent,
        background: theme.colors.background,
        card: theme.colors.surface,
        text: theme.colors.textPrimary,
        border: theme.colors.border,
        notification: theme.colors.accent,
      },
    };
  }, [theme]);

  React.useEffect(() => {
    initialize();
  }, [initialize]);

  if (!isInitialized) {
    console.log('>>> [BOOT] RootNavigator: waiting for initialization');
    return (
      <GlobalBackground>
        <View
          style={[styles.loading, { backgroundColor: theme.colors.background }]}
        >
          <GlobalLoader
            variant="inline"
            size="large"
            color={theme.colors.primary}
          />
        </View>
      </GlobalBackground>
    );
  }

  const isLoggedIn = !!session || isAuthenticated;
  console.log('>>> [BOOT] RootNavigator: isLoggedIn =', isLoggedIn);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <StatusBar
        barStyle={theme.isDark ? 'light-content' : 'dark-content'}
        backgroundColor={theme.colors.background}
      />
      <NavigationContainer
        ref={navigationRef}
        linking={linking}
        theme={navTheme}
        onReady={flushPendingNavigations}
      >
        {isLoggedIn ? <AuthenticatedNavigator /> : <GuestNavigator />}
      </NavigationContainer>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default RootNavigator;
