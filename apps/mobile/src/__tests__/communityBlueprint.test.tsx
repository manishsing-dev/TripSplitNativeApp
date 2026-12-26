import React from 'react';
import { Text } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('../core/storage/MMKVStorage', () => {
  const store = new Map<string, string>();
  return {
    MMKVStorage: {
      __store: store,
      getString: jest.fn((k: string) => store.get(k) ?? null),
      setItem: jest.fn((k: string, v: string) => store.set(k, v)),
      getObject: jest.fn((k: string) => {
        const raw = store.get(k);
        return raw ? JSON.parse(raw) : null;
      }),
      setObject: jest.fn((k: string, v: unknown) =>
        store.set(k, JSON.stringify(v)),
      ),
      getNumber: jest.fn(),
      setNumber: jest.fn(),
      getBoolean: jest.fn(),
      setBoolean: jest.fn(),
      deleteItem: jest.fn((k: string) => store.delete(k)),
      clearAll: jest.fn(() => store.clear()),
    },
  };
});

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, ScrollView, FlatList } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      ScrollView: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(ScrollView, { style, ...rest }, children),
      FlatList,
      createAnimatedComponent: (Comp: any) => Comp,
    },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useAnimatedScrollHandler: () => jest.fn(),
    useReducedMotion: () => false,
    withSpring: (v: number) => v,
    withTiming: (v: number) => v,
    interpolate: (v: number) => v,
    Extrapolation: { CLAMP: 'clamp' },
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => {}),
}));

const mockReconcileServerTrips = jest.fn(async () => {});
const mockReconcileServerExpenses = jest.fn(async () => {});
const mockSetSyncMetadata = jest.fn(async () => {});

jest.mock('../repositories/trip.repository', () => ({
  tripRepository: {
    reconcileServerTrips: (trips: any, opts?: any) =>
      (mockReconcileServerTrips as any)(trips, opts),
  },
}));

jest.mock('../repositories/expense.repository', () => ({
  expenseRepository: {
    hasFinancialConflict: jest.fn(async () => false),
    reconcileServerExpenses: (tripId: any, expenses: any) =>
      (mockReconcileServerExpenses as any)(tripId, expenses),
  },
}));

jest.mock('../db', () => ({
  getLocalDatabase: () => ({
    setSyncMetadata: (key: any, value: any) =>
      (mockSetSyncMetadata as any)(key, value),
  }),
}));

const mockAuthState = {
  user: {
    id: 'user-1',
    displayName: 'Alex Traveler',
    roles: ['customer', 'vendor'],
    activeMode: 'customer',
  },
  isAuthenticated: true,
};

jest.mock('../stores/auth.store', () => ({
  useAuthStore: () => mockAuthState,
  getUserRoles: () => mockAuthState.user.roles,
  getUserActiveMode: () => mockAuthState.user.activeMode,
  isAdminUser: () => false,
}));

jest.mock('../components/navigation/ModeSwitchContext', () => ({
  useModeFlip: () => ({ triggerModeFlip: jest.fn() }),
}));

jest.mock('../hooks/useUserJourneyState', () => ({
  useUserJourneyState: () => ({ stage: 'ACTIVE', hasBusinesses: true }),
}));

jest.mock('../hooks/usePlatformFlags', () => ({
  usePlatformFlags: () => ({ marketplaceEnabled: true }),
}));

jest.mock('../hooks', () => ({
  useUnreadCount: () => ({ data: 0 }),
}));

jest.mock('../components/ui/Typography', () => {
  const ReactMock = require('react');
  const { Text: RNText } = require('react-native');
  return {
    Typography: ({ children, ...rest }: any) =>
      ReactMock.createElement(RNText, rest, children),
  };
});

jest.mock('../components/ui/BottomSheet', () => {
  const ReactMock = require('react');
  const { View, Text: RNText } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children, testID }: any) =>
      visible
        ? ReactMock.createElement(
            View,
            { testID },
            title ? ReactMock.createElement(RNText, null, title) : null,
            children,
          )
        : null,
  };
});

jest.mock('../components/ui/Button', () => {
  const ReactMock = require('react');
  const { Pressable, Text: RNText } = require('react-native');
  return {
    Button: ({ title, onPress, testID }: any) =>
      ReactMock.createElement(
        Pressable,
        { onPress, testID },
        ReactMock.createElement(RNText, null, title),
      ),
  };
});

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text: RNText } = require('react-native');
  return function MockAppIcon({ name }: { name: string }) {
    return ReactMock.createElement(RNText, null, name);
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@react-native-community/datetimepicker', () => {
  const ReactMock = require('react');
  const { Text: RNText } = require('react-native');
  return function MockPicker() {
    return ReactMock.createElement(RNText, null, 'DatePicker');
  };
});

const mockRouterPush = jest.fn();
const mockRouterReplace = jest.fn();

jest.mock('expo-router', () => ({
  router: {
    push: (...args: any[]) => (mockRouterPush as any)(...args),
    replace: (...args: any[]) => (mockRouterReplace as any)(...args),
    back: jest.fn(),
  },
  useRouter: () => ({
    push: (...args: any[]) => (mockRouterPush as any)(...args),
    replace: (...args: any[]) => (mockRouterReplace as any)(...args),
    back: jest.fn(),
  }),
  usePathname: () => '/home',
  useLocalSearchParams: () => ({ slug: 'goa-coastal-escape-a1b2' }),
}));

const mockSampleBlueprint: any = {
  slug: 'goa-coastal-escape-a1b2',
  sourceTripId: 'trip_src_1',
  creatorUserId: 'creator_1',
  creatorSnapshot: { displayName: 'Maya', publishedCount: 3 },
  regionCode: 'IN',
  destinationCity: 'Goa',
  destinationCountry: 'India',
  title: 'Goa 4D Coastal Escape',
  summary: 'Relaxed coastal stops and beaches.',
  durationDays: 3, // 2 nights
  recommendedGroupSize: 2,
  budgetTier: 'STANDARD',
  currency: 'INR',
  estimatedTotalMinor: 700000,
  estimatedPerPersonMinor: 350000,
  tags: ['coastal', 'weekend'],
  visibility: 'PUBLIC_COMMUNITY',
  status: 'ACTIVE',
  cloneCount: 12,
  saveCount: 3,
  hasWakeruVendors: true,
  days: [
    {
      dayNumber: 1,
      title: 'Day 1: Goa Arrival',
      stops: [
        {
          stopOrder: 1,
          title: 'Coastal Villa Check-in',
          category: 'STAY',
          timeWindow: 'AFTERNOON',
          location: { name: 'Calangute' },
          estimatedCostMinor: 200000,
          costBasis: 'PER_NIGHT',
          vendorRef: {
            isWakeruPartner: true,
            businessId: 'biz_paused_1',
            serviceId: 'svc_paused_1',
            businessNameSnapshot: 'Coastal Villa',
            serviceTitleSnapshot: 'Garden Room',
            liveStatus: 'UNAVAILABLE_OR_PAUSED',
          },
        },
      ],
    },
  ],
  budgetBenchmarks: [
    {
      category: 'Stay',
      label: 'Stays',
      estimatedMinor: 200000,
      costBasis: 'PER_NIGHT',
    },
    {
      category: 'Food & Dining',
      label: 'Food',
      estimatedMinor: 100000,
      costBasis: 'PER_PERSON',
    },
    {
      category: 'Transport',
      label: 'Cabs',
      estimatedMinor: 100000,
      costBasis: 'PER_GROUP',
    },
  ],
};

jest.mock('../services/api/community.api', () => ({
  communityApi: {
    getBySlug: jest.fn(async () => ({
      data: { blueprint: mockSampleBlueprint },
    })),
    getFeed: jest.fn(async () => ({
      data: {
        blueprints: [mockSampleBlueprint],
        pagination: { page: 1, total: 1 },
      },
    })),
    publishFromTrip: jest.fn(async () => ({
      data: { blueprint: mockSampleBlueprint },
    })),
    cloneBlueprint: jest.fn(),
  },
}));

import { PublishBlueprintSheet } from '../components/community/PublishBlueprintSheet';
import {
  CloneBlueprintModal,
  computeCloneBudgetEstimate,
} from '../components/community/CloneBlueprintModal';
import { hydrateClonedTripOffline } from '../hooks/useCommunity';
import CommunityBlueprintDetailScreen from '../app/(app)/community/[slug]';
import { AppSidebar } from '../components/ui/AppSidebar';

function renderWithQuery(ui: React.ReactElement) {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe('Mobile Community Trip Blueprints', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAuthState.user.activeMode = 'customer';
  });

  it('renders Privacy & Safety Shield message inside PublishBlueprintSheet', () => {
    const trip: any = {
      _id: 'trip_1',
      title: 'Goa Getaway',
      description: 'Sun & sand',
      baseCurrency: 'INR',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
    };

    const { getByTestId, getByText } = renderWithQuery(
      <PublishBlueprintSheet visible={true} onClose={jest.fn()} trip={trip} />,
    );

    expect(getByTestId('privacy-safety-shield')).toBeTruthy();
    expect(
      getByText(
        /Friend names, IOUs, receipt photos, and check-in PINs\/OTPs are automatically stripped/i,
      ),
    ).toBeTruthy();
  });

  it('scales group-size budget math dynamically inside CloneBlueprintModal', () => {
    // 2000*2 nights + 1000*4 pax + 1000 flat = 9000 INR total (900000 minor), 2250 INR/pax
    const est = computeCloneBudgetEstimate(
      mockSampleBlueprint.budgetBenchmarks,
      4,
      3,
    );
    expect(est.estimatedTotalMinor).toBe(900000);
    expect(est.estimatedPerPersonMinor).toBe(225000);

    const { getByTestId } = renderWithQuery(
      <CloneBlueprintModal
        visible={true}
        onClose={jest.fn()}
        blueprint={mockSampleBlueprint}
      />,
    );

    expect(getByTestId('group-size-value').props.children).toBe(2);
    expect(getByTestId('clone-est-total').props.children).toContain('7,000');

    fireEvent.press(getByTestId('group-size-plus'));
    expect(getByTestId('group-size-value').props.children).toBe(3);
    expect(getByTestId('clone-est-total').props.children).toContain('8,000');
  });

  it('hydrates cloned trip, plan, and expenses into SQLite as SYNCED without duplicate outbox upload', async () => {
    const payload: any = {
      trip: { _id: 'trip_cloned_9', title: 'Goa 4D Coastal Escape' },
      travelPlan: { tripId: 'trip_cloned_9', itinerary: [{ day: 'Day 1' }] },
      expenses: [{ _id: 'exp_1', title: 'Planned: Stays', amountLocal: 4000 }],
      clonedFromBlueprintSlug: 'goa-coastal-escape-a1b2',
      exchangeRateUsed: 1,
    };

    await hydrateClonedTripOffline(payload);

    expect(mockReconcileServerTrips).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          _id: 'trip_cloned_9',
          title: 'Goa 4D Coastal Escape',
        }),
      ],
      { force: true },
    );
    expect(mockReconcileServerExpenses).toHaveBeenCalledWith('trip_cloned_9', [
      expect.objectContaining({ _id: 'exp_1', tripId: 'trip_cloned_9' }),
    ]);
    expect(mockSetSyncMetadata).toHaveBeenCalledWith(
      'plan_trip_cloned_9',
      JSON.stringify(payload.travelPlan),
    );
  });

  it('shows muted Seasonal / Currently Unavailable badge for paused Postgres vendors on Detail screen', async () => {
    const { findByText } = renderWithQuery(<CommunityBlueprintDetailScreen />);
    expect(await findByText('Seasonal / Currently Unavailable')).toBeTruthy();
    expect(await findByText('Coastal Villa')).toBeTruthy();
  });

  it('isolates Community Plans strictly to Traveler Mode inside AppSidebar and navigates to /community', () => {
    mockAuthState.user.activeMode = 'customer';
    const onClose = jest.fn();
    const travelerRender = renderWithQuery(
      <AppSidebar
        open={true}
        collapsed={false}
        onClose={onClose}
        onToggleCollapsed={jest.fn()}
      />,
    );
    const communityBtn = travelerRender.queryByText('Community Plans');
    expect(communityBtn).toBeTruthy();
    fireEvent.press(communityBtn!);
    expect(onClose).toHaveBeenCalled();
    expect(mockRouterPush).toHaveBeenCalledWith('/community');

    mockAuthState.user.activeMode = 'vendor';
    const vendorRender = renderWithQuery(
      <AppSidebar
        open={true}
        collapsed={false}
        onClose={jest.fn()}
        onToggleCollapsed={jest.fn()}
      />,
    );
    expect(vendorRender.queryByText('Community Plans')).toBeNull();
  });

  it('clones a blueprint via CloneBlueprintModal, hydrates SQLite, and navigates to the new trip ID', async () => {
    const { communityApi } = require('../services/api/community.api');
    (communityApi.cloneBlueprint as jest.Mock).mockResolvedValueOnce({
      data: {
        trip: {
          _id: 'trip_cloned_99',
          title: 'Goa 4D Coastal Escape',
          stops: [],
        },
        travelPlan: { tripId: 'trip_cloned_99', itinerary: [] },
        expenses: [
          { _id: 'exp_99', tripId: 'trip_cloned_99', title: 'Planned: Stays' },
        ],
        clonedFromBlueprintSlug: 'goa-coastal-escape-a1b2',
        exchangeRateUsed: 1,
      },
    });

    const onClose = jest.fn();
    const { getByTestId } = renderWithQuery(
      <CloneBlueprintModal
        visible={true}
        onClose={onClose}
        blueprint={mockSampleBlueprint}
      />,
    );

    fireEvent.press(getByTestId('confirm-clone-btn'));
    await new Promise(resolve => setTimeout(resolve, 25));

    expect(mockReconcileServerTrips).toHaveBeenCalled();
    expect(mockSetSyncMetadata).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(mockRouterReplace).toHaveBeenCalledWith('/trips/trip_cloned_99');
  });

  it('maps /community, /blueprint/[slug], and /expenses/create in React Navigation route-mapper', () => {
    const { mapPathToRoute } = require('../navigation/route-mapper');
    expect(mapPathToRoute('/community')).toEqual({
      name: 'CommunityPlans',
      params: {},
    });
    expect(mapPathToRoute('/(app)/community')).toEqual({
      name: 'CommunityPlans',
      params: {},
    });
    expect(mapPathToRoute('/community/goa-coastal-escape-a1b2')).toEqual({
      name: 'CommunityBlueprintDetail',
      params: { slug: 'goa-coastal-escape-a1b2' },
    });
    expect(mapPathToRoute('/blueprint/goa-coastal-escape-a1b2')).toEqual({
      name: 'CommunityBlueprintDetail',
      params: { slug: 'goa-coastal-escape-a1b2' },
    });
    expect(mapPathToRoute('/expenses/create')).toEqual({
      name: 'ExpenseCreate',
      params: {},
    });
    expect(mapPathToRoute('/vendor/organization')).toEqual({
      name: 'VendorOrganization',
      params: {},
    });
    expect(mapPathToRoute('/(app)/explore/org/himalayan-trails')).toEqual({
      name: 'OrganizationPortfolio',
      params: { slug: 'himalayan-trails' },
    });
    expect(mapPathToRoute('/(app)/expenses/new')).toEqual({
      name: 'ExpenseCreate',
      params: {},
    });
    expect(mapPathToRoute('/(app)/trips/trip_42/expenses/new')).toEqual({
      name: 'AddExpense',
      params: { id: 'trip_42' },
    });
    expect(mapPathToRoute('/profile/danger-zone')).toEqual({
      name: 'Privacy',
      params: {},
    });
    expect(mapPathToRoute('/(auth)/verify-email')).toEqual({
      name: 'VerifyEmail',
      params: {},
    });
    expect(mapPathToRoute('/settlements/create?expenseId=exp_1')).toEqual({
      name: 'SettlementsList',
      params: { expenseId: 'exp_1' },
    });
  });

  it('uses wakeru.net SITE_URL when generating shareable blueprint links', async () => {
    const {
      PublishBlueprintSheet,
    } = require('../components/community/PublishBlueprintSheet');
    const { communityApi } = require('../services/api/community.api');
    (communityApi.publishFromTrip as jest.Mock).mockResolvedValueOnce({
      data: { blueprint: mockSampleBlueprint },
    });

    const { getByText, findByText } = renderWithQuery(
      <PublishBlueprintSheet
        visible={true}
        onClose={jest.fn()}
        trip={
          {
            _id: 'trip_1',
            title: 'Goa Escape',
            baseCurrency: 'INR',
            startDate: '2026-12-10',
            endDate: '2026-12-13',
          } as any
        }
      />,
    );

    fireEvent.press(getByText('Create Private Share Link'));
    expect(
      await findByText('https://wakeru.net/blueprint/goa-coastal-escape-a1b2'),
    ).toBeTruthy();
  });
});
