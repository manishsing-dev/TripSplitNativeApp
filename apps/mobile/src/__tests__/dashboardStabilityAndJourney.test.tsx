import React from 'react';
import {
  act,
  fireEvent,
  render,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { type QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';

jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN', regionRevision: 0 };
  return {
    useRegionStore: Object.assign((selector: any) => selector(state), {
      getState: () => state,
    }),
  };
});
// The new inbox preview has its own rendered tests; isolate existing dashboard behavior here.
// The optional decorative scene has its own scoped tests.
jest.mock('../components/theming/SeasonalDashboardScene', () => ({
  SeasonalDashboardScene: () => null,
}));
jest.mock('../components/dashboard/ActionCenterPreview', () => ({
  ActionCenterPreview: () => null,
}));
jest.mock('../db', () => ({
  getLocalDatabase: () => ({ getSyncMetadata: async () => null }),
}));

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, Text, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      Text: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(Text, { style, ...rest }, children),
      createAnimatedComponent:
        (Comp: any) =>
        ({ children, style, ...rest }: any) =>
          ReactMock.createElement(
            Comp || Pressable,
            { style, ...rest },
            children,
          ),
    },
    FadeInDown: { delay: () => ({ duration: () => ({}) }) },
    FadeInUp: { delay: () => ({ duration: () => ({}) }) },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useReducedMotion: () => false,
    withTiming: (v: number) => v,
    withSpring: (v: number) => v,
    withRepeat: (v: number) => v,
    withSequence: (v: number) => v,
    interpolate: (v: number) => v,
    Easing: { inOut: () => ({}), ease: {} },
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style, ...rest }: any) =>
      ReactMock.createElement(View, { style, ...rest }, children),
  };
});

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    replace: jest.fn(),
  },
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

const mockStorageBooleans = new Map<string, boolean>();
jest.mock('../utils/storage', () => ({
  storage: {
    getBoolean: jest.fn((key: string) => mockStorageBooleans.get(key) ?? false),
    setBoolean: jest.fn((key: string, val: boolean) => {
      mockStorageBooleans.set(key, val);
    }),
    delete: jest.fn((key: string) => {
      mockStorageBooleans.delete(key);
    }),
  },
}));

const mockAuthState: {
  user: any;
  isAuthenticated: boolean;
  isInitialized: boolean;
} = {
  user: {
    id: 'usr_1',
    displayName: 'Manish Singh',
    photoURL: null,
    stats: { totalExpenses: 0, totalSettled: 0 },
  },
  isAuthenticated: true,
  isInitialized: true,
};

jest.mock('../stores/auth.store', () => ({
  useAuthStore: Object.assign(
    (selector?: (s: typeof mockAuthState) => any) =>
      selector ? selector(mockAuthState) : mockAuthState,
    { getState: () => mockAuthState },
  ),
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    mode: 'light',
    borderRadius: { sm: 6, md: 8, lg: 12, xl: 16, card: 16, full: 9999 },
    spacing: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, '2xl': 24 },
    shadows: {
      none: {},
      sm: {},
      md: {},
      lg: {},
      card: {},
    },
    typography: {
      fontSize: {
        xs: 11,
        sm: 12,
        base: 14,
        md: 15,
        lg: 17,
        xl: 19,
        '2xl': 22,
        '3xl': 26,
        '4xl': 30,
        '5xl': 36,
      },
      lineHeight: { tight: 1.2, normal: 1.4, relaxed: 1.5 },
      fontWeight: {
        normal: '400',
        medium: '500',
        semibold: '600',
        bold: '700',
        extrabold: '800',
        black: '900',
      },
      fontFamily: { preset: 'system' },
      letterSpacing: { tight: -0.4, normal: 0, wide: 0.5, widest: 1.6 },
    },
    colors: {
      background: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceElevated: '#F1F5F9',
      surfaceMuted: '#F8FAFC',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderLight: '#F1F5F9',
      borderStrong: '#CBD5E1',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      textInverse: '#FFFFFF',
      primary: '#16A34A',
      primaryBg: '#DCFCE7',
      accent: '#00B37E',
      accentOn: '#FFFFFF',
      positive: '#0E9F63',
      negative: '#E5384F',
      success: '#16A34A',
      successBg: '#DCFCE7',
      warning: '#D98A00',
      warningBg: '#FEF3C7',
      danger: '#DC2626',
      dangerBg: '#FEE2E2',
      info: '#2563EB',
      infoBg: '#DBEAFE',
    },
  }),
}));

jest.mock('../utils/haptics', () => ({
  haptics: { light: jest.fn() },
}));

jest.mock('../hooks/useResponsive', () => ({
  useResponsive: () => ({ isMobile: true, isDesktop: false }),
}));

jest.mock('../hooks/useAds', () => ({
  useAds: () => ({ isAdFree: true }),
}));

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ name }: { name: string }) =>
      ReactMock.createElement(Text, { testID: `icon-${name}` }, name),
  };
});

jest.mock('../components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: { children?: React.ReactNode }) => {
    const ReactMock = require('react');
    const { View } = require('react-native');
    return ReactMock.createElement(View, null, children);
  },
}));

jest.mock('../components/navigation/ModeSwitch', () => ({
  ModeSwitch: () => null,
}));

jest.mock('../components/dashboard/MoneyOverviewWidget', () => ({
  MoneyOverviewWidget: () => null,
}));

jest.mock('../components/finance/BalanceBreakdownModal', () => ({
  BalanceBreakdownModal: () => null,
}));

jest.mock('../components/trips/SearchFilterModal', () => ({
  SearchFilterModal: () => null,
}));

jest.mock('../components/ads/TravelAffiliateCard', () => ({
  TravelAffiliateCard: () => null,
}));

jest.mock('../components/dashboard/NewUserDashboard', () => ({
  NewUserDashboard: () => {
    const ReactMock = require('react');
    const { Text } = require('react-native');
    return ReactMock.createElement(
      Text,
      { testID: 'new-user-dashboard' },
      'NewUserDashboard',
    );
  },
}));

jest.mock('../components/dashboard/JoinedTripBanner', () => ({
  JoinedTripBanner: () => null,
}));

const mockGetLocalTrips = jest.fn(async () => [] as any[]);
jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    getLocalTrips: () => mockGetLocalTrips(),
  },
}));

const mockGetTripExpenses = jest.fn(async () => [] as any[]);
jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    hasFinancialConflict: jest.fn(async () => false),
    getDashboardExpenses: () => mockGetTripExpenses(),
  },
}));

const mockGetDashboard = jest.fn();
jest.mock('../services/api/dashboard.api', () => ({
  dashboardApi: {
    getDashboard: (...args: any[]) => mockGetDashboard(...args),
    getSummary: jest.fn(),
    getBalances: jest.fn(),
    getTrips: jest.fn(),
    getAnalytics: jest.fn(),
    getActions: jest.fn(),
  },
}));

import { useDashboard } from '../hooks/useDashboard';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useUserJourneyState } from '../hooks/useUserJourneyState';
import DashboardScreen from '../app/(app)/(tabs)/dashboard';
import { router } from 'expo-router';

function createTestClient() {
  return createTestQueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: Infinity,
      },
    },
  });
}

function makeWrapper(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('TripSplitNative Dashboard Stability, Journey Classification & Web Parity', () => {
  beforeEach(() => {
    bindSyncAccount('usr_1', true);
    jest.clearAllMocks();
    mockGetDashboard.mockReset();
    mockStorageBooleans.clear();
    mockGetLocalTrips.mockResolvedValue([]);
    mockGetTripExpenses.mockResolvedValue([]);
    mockAuthState.isAuthenticated = true;
    mockAuthState.isInitialized = true;
    mockAuthState.user = {
      id: 'usr_1',
      displayName: 'Manish Singh',
      photoURL: null,
      stats: { totalExpenses: 0, totalSettled: 0 },
    };
  });

  afterEach(() => bindSyncAccount(null, true));

  it('rejects a successful delayed dashboard response after account switch without local fallback', async () => {
    bindSyncAccount('alice', true);
    mockGetDashboard.mockImplementationOnce(async () => {
      bindSyncAccount('bob');
      return { success: true, data: { quickStats: { totalTrips: 10 } } };
    });
    const client = createTestClient();
    const { result } = renderHook(() => useDashboard(), {
      wrapper: makeWrapper(client),
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
    expect(mockGetLocalTrips).not.toHaveBeenCalled();
    bindSyncAccount(null);
  });

  it('distinguishes explicit zero dashboard counts from malformed success without local fallback', async () => {
    mockGetDashboard.mockResolvedValueOnce({
      success: true,
      data: { quickStats: { totalTrips: 0 } },
    });
    const client = createTestClient();
    const { result, unmount } = renderHook(() => useDashboard(), {
      wrapper: makeWrapper(client),
    });
    await waitFor(() =>
      expect(result.current.data?.quickStats.totalTrips).toBe(0),
    );
    unmount();
    client.clear();
    mockGetDashboard.mockResolvedValueOnce({
      success: true,
      data: { quickStats: null },
    });
    const malformed = renderHook(() => useDashboard(), {
      wrapper: makeWrapper(client),
    });
    await waitFor(() => expect(malformed.result.current.isError).toBe(true));
    expect(malformed.result.current.data).toBeUndefined();
    expect(mockGetLocalTrips).not.toHaveBeenCalled();
  });

  it('does not fetch dashboard before auth initialization completes', async () => {
    mockAuthState.isInitialized = false;
    mockAuthState.isAuthenticated = false;
    const client = createTestClient();

    const { result } = renderHook(
      () => useDashboard({ sections: 'balances,trips,analytics,actions' }),
      { wrapper: makeWrapper(client) },
    );

    expect(result.current.fetchStatus).toBe('idle');
    expect(mockGetDashboard).not.toHaveBeenCalled();
  });

  it('surfaces API server/500 errors instead of poisoning cache with zero-balance offline fallback', async () => {
    mockGetLocalTrips.mockResolvedValue([
      {
        id: 't_local_1',
        title: 'Local Trip',
        status: 'active',
        baseCurrency: 'INR',
      },
    ]);
    mockGetDashboard.mockRejectedValue({
      statusCode: 500,
      response: { status: 500 },
      message: 'Internal server error',
    });

    const client = createTestClient();
    const { result } = renderHook(() => useDashboard(), {
      wrapper: makeWrapper(client),
    });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.data).toBeUndefined();
  });

  it('falls back to local SQLite only on transient offline error when local trips/expenses exist', async () => {
    mockGetLocalTrips.mockResolvedValue([
      {
        id: 't_local_1',
        title: 'Offline Bali Plan',
        status: 'planning',
        startDate: '2028-01-10T00:00:00.000Z',
        endDate: '2028-01-15T00:00:00.000Z',
        baseCurrency: 'USD',
        totalSpentMinor: 25000,
        totalBudgetMinor: 100000,
      },
    ]);
    mockGetTripExpenses.mockResolvedValue([
      {
        _id: 'e1',
        title: 'Flight',
        paidBy: 'usr_1',
        amountBase: 250,
        date: '2026-12-10T00:00:00.000Z',
        category: 'transport',
      },
    ]);
    mockGetDashboard.mockRejectedValue({
      code: 'NETWORK_OFFLINE',
      message: 'Network Error',
    });

    const client = createTestClient();
    const { result } = renderHook(() => useDashboard(), {
      wrapper: makeWrapper(client),
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.quickStats.totalTrips).toBe(1);
    expect(result.current.data?.quickStats.totalExpenses).toBe(1);
    expect(result.current.data?.upcomingTrips).toHaveLength(1);
    expect(result.current.data?.activeTrips[0].baseCurrency).toBe('USD');
  });

  it('replaces verified debt with unavailable balances on outage', async () => {
    mockGetLocalTrips.mockResolvedValue([
      { id: 'one', status: 'active', baseCurrency: 'USD' },
    ]);
    mockGetDashboard
      .mockResolvedValueOnce({
        success: true,
        data: {
          balances: {
            totalOwed: 42,
            totalLent: 0,
            netBalance: -42,
            baseCurrency: 'USD',
          },
          quickStats: { totalTrips: 1 },
        },
      })
      .mockRejectedValue({ code: 'NETWORK_OFFLINE' });
    const client = createTestClient();
    const screen = render(<DashboardScreen />, {
      wrapper: makeWrapper(client),
    });
    await waitFor(() =>
      expect(screen.getByText('You owe in total')).toBeTruthy(),
    );
    await act(async () => {
      await client.refetchQueries();
    });
    await waitFor(() =>
      expect(screen.getByText('Balances unavailable')).toBeTruthy(),
    );
    expect(screen.getByText(/1 local trip.*Last sync unknown/)).toBeTruthy();
    expect(screen.queryByText('All balances settled up')).toBeNull();
  }, 30000);

  it('classifies existing user via quickStats/recentlyCompleted using one shared dashboard request and never shows NewUserDashboard on error', async () => {
    // 1. Simulate server error first: must NOT classify as isNewUser
    mockGetDashboard.mockRejectedValueOnce({
      statusCode: 503,
      response: { status: 503 },
      message: 'Service unavailable',
    });

    const client1 = createTestClient();
    const errHook = renderHook(() => useUserJourneyState(), {
      wrapper: makeWrapper(client1),
    });

    await waitFor(() => expect(errHook.result.current.isError).toBe(true));
    expect(errHook.result.current.isNewUser).toBe(false);
    mockGetDashboard.mockClear();

    // 2. Existing user with quickStats & recentlyCompleted: shares 1 call, classifies as existing
    mockGetDashboard.mockResolvedValue({
      success: true,
      data: {
        balances: {
          totalOwed: 0,
          totalLent: 1200,
          netBalance: 1200,
          baseCurrency: 'INR',
        },
        activeTrips: [],
        upcomingTrips: [],
        recentlyCompleted: [
          {
            tripId: 'trip_goa_1',
            title: 'Goa Reunion',
            status: 'completed',
            baseCurrency: 'INR',
            totalSpent: 5400,
            totalBudget: 10000,
          },
        ],
        recentExpenses: [{ _id: 'exp_1', title: 'Dinner', amountBase: 1200 }],
        monthlyTrend: [{ month: '2026-12', total: 5400 }],
        categories: [{ category: 'food', totalAmount: 5400, percentage: 100 }],
        pendingActions: [
          {
            actionType: 'view_trips',
            title: 'Trip Ending Soon',
            message: 'Goa ends in 1d',
            priority: 'urgent',
            count: 1,
            actionData: { filter: 'ending-soon' },
          },
        ],
        quickStats: {
          totalTrips: 1,
          activeTripsCount: 0,
          totalExpenses: 3,
          totalSpentBase: 5400,
        },
      },
    });

    const client2 = createTestClient();
    const okHook = renderHook(() => useUserJourneyState(), {
      wrapper: makeWrapper(client2),
    });

    await waitFor(() => expect(okHook.result.current.hasTrips).toBe(true));
    expect(okHook.result.current.hasExpenses).toBe(true);
    expect(okHook.result.current.isNewUser).toBe(false);
    expect(okHook.result.current.isActiveUser).toBe(true);
    expect(mockGetDashboard).toHaveBeenCalledTimes(1);
    expect(mockGetDashboard).toHaveBeenCalledWith({
      sections: 'balances,trips,analytics,actions',
    });
  });

  it('DashboardScreen keeps navigation available while the current dashboard is pending', async () => {
    let finish!: (value: any) => void;
    mockGetDashboard.mockImplementationOnce(
      () =>
        new Promise(resolve => {
          finish = resolve;
        }),
    );
    const client = createTestClient();
    const screen = render(
      <QueryClientProvider client={client}>
        <DashboardScreen />
      </QueryClientProvider>,
    );
    await waitFor(() =>
      expect(screen.getByText('Loading your dashboard')).toBeTruthy(),
    );
    expect(screen.getByLabelText('Search trips')).toBeTruthy();
    expect(screen.getByLabelText('My trips')).toBeTruthy();
    expect(screen.queryByTestId('new-user-dashboard')).toBeNull();
    expect(screen.queryByText('All balances settled up')).toBeNull();
    fireEvent.press(screen.getByLabelText('My trips'));
    expect(router.push).toHaveBeenCalledWith('/(app)/(tabs)/home');
    await act(async () => {
      finish({
        success: true,
        data: {
          quickStats: { totalTrips: 1, totalExpenses: 1 },
          activeTrips: [],
          balances: {
            baseCurrency: 'USD',
            totalOwed: 1,
            totalLent: 2,
            netBalance: 1,
          },
        },
      });
    });
    await waitFor(() =>
      expect(screen.queryByText('Loading your dashboard')).toBeNull(),
    );
  });

  it('DashboardScreen renders Retry UI on initial failure, shows Planning badge + currency formatting, preserves action filters, and refreshes cleanly', async () => {
    // 1. Initial load failure -> shows Retry UI, NOT NewUserDashboard
    mockGetDashboard.mockRejectedValueOnce({
      statusCode: 502,
      response: { status: 502 },
      message: 'Bad Gateway',
    });

    const client = createTestClient();
    const screen = render(
      <QueryClientProvider client={client}>
        <DashboardScreen />
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText('Unable to Load Dashboard')).toBeTruthy(),
    );
    expect(screen.queryByTestId('new-user-dashboard')).toBeNull();

    // 2. Retry succeeds with USD Planning trip + WAK-34 ending-soon alert
    mockGetDashboard.mockResolvedValueOnce({
      success: true,
      data: {
        balances: {
          totalOwed: 50,
          totalLent: 200,
          netBalance: 150,
          baseCurrency: 'USD',
        },
        activeTrips: [
          {
            tripId: 'trip_usd_1',
            title: 'Tokyo Spring',
            status: 'planning',
            baseCurrency: 'USD',
            totalSpent: 420,
            totalBudget: 1500,
            daysLeft: 12,
            memberPreviews: [],
          },
        ],
        upcomingTrips: [],
        recentlyCompleted: [],
        recentExpenses: [
          { _id: 'exp_usd_1', title: 'JR Pass', amountBase: 420 },
        ],
        monthlyTrend: [{ month: '2026-12', total: 420 }],
        categories: [
          { category: 'transport', totalAmount: 420, percentage: 100 },
        ],
        pendingActions: [
          {
            actionType: 'view_trips',
            title: 'Trip Ending Soon',
            message: 'Tokyo starts soon',
            priority: 'high',
            count: 1,
            actionData: { filter: 'ending-soon' },
          },
        ],
        quickStats: {
          totalTrips: 1,
          activeTripsCount: 1,
          totalExpenses: 1,
          totalSpentBase: 420,
        },
      },
    });

    fireEvent.press(screen.getByText('Retry'));

    await waitFor(() => expect(screen.getByText('Tokyo Spring')).toBeTruthy());
    expect(screen.getByText('Planning')).toBeTruthy();
    expect(screen.getAllByText('$420').length).toBeGreaterThanOrEqual(3);
    expect(screen.getByText('of $1.5K')).toBeTruthy();
    expect(screen.queryByText('₹420')).toBeNull();

    // Clicking PendingAction forwards filter=ending-soon (WAK-34)
    fireEvent.press(screen.getByText('Trip Ending Soon'));
    expect(router.push).toHaveBeenCalledWith(
      '/(app)/(tabs)/home?filter=ending-soon&status=active',
    );

    // Explicit Refresh button fires consolidated refresh=1 call once
    mockGetDashboard.mockResolvedValueOnce({
      success: true,
      data: {
        balances: {
          totalOwed: 50,
          totalLent: 200,
          netBalance: 150,
          baseCurrency: 'USD',
        },
        activeTrips: [
          {
            tripId: 'trip_usd_1',
            title: 'Tokyo Spring Refreshed',
            status: 'planning',
            baseCurrency: 'USD',
            totalSpent: 480,
            totalBudget: 1500,
            daysLeft: 12,
            memberPreviews: [],
          },
        ],
        upcomingTrips: [],
        recentlyCompleted: [],
        recentExpenses: [
          { _id: 'exp_usd_1', title: 'JR Pass', amountBase: 480 },
        ],
        monthlyTrend: [{ month: '2026-12', total: 480 }],
        categories: [
          { category: 'transport', totalAmount: 480, percentage: 100 },
        ],
        pendingActions: [],
        quickStats: {
          totalTrips: 1,
          activeTripsCount: 1,
          totalExpenses: 1,
          totalSpentBase: 480,
        },
      },
    });

    const callsBeforeRefresh = mockGetDashboard.mock.calls.length;
    await act(async () => {
      fireEvent.press(screen.getByLabelText('Refresh dashboard'));
    });

    await waitFor(() =>
      expect(screen.getByText('Tokyo Spring Refreshed')).toBeTruthy(),
    );
    expect(mockGetDashboard.mock.calls.length).toBe(callsBeforeRefresh + 1);
    expect(mockGetDashboard).toHaveBeenLastCalledWith({
      sections: 'balances,trips,analytics,actions',
      refresh: '1',
    });
  });
});
