import React from 'react';
import { Text } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import {
  act,
  render,
  fireEvent,
  renderHook,
  waitFor,
} from '@testing-library/react-native';
import { bindSyncAccount } from '../db/sessionEpoch';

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
const mockSetSyncMetadata = jest.fn(async (_key: string, _value: string) => {});
const mockGetTripById = jest.fn(async (_id: string): Promise<any> => null);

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
    getCanonicalTripId: async (tripId: string) => tripId,
    getTripById: (tripId: string) => mockGetTripById(tripId),
    getExpenseById: async () => null,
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
      success: true,
      data: { blueprint: mockSampleBlueprint },
    })),
    getFeed: jest.fn(async () => ({
      success: true,
      data: {
        blueprints: [mockSampleBlueprint],
        pagination: { page: 1, total: 1 },
      },
    })),
    publishFromTrip: jest.fn(async () => ({
      success: true,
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
import {
  hydrateClonedTripOffline,
  useBlueprintDetail,
  useCommunityBlueprints,
  useCloneBlueprint,
} from '../hooks/useCommunity';
import { currentCommunityScope } from '../services/communityReadPrivacy';
import { useRegionStore } from '../stores/region.store';
import CommunityBlueprintDetailScreen from '../app/(app)/community/[slug]';
import { AppSidebar } from '../components/ui/AppSidebar';

function clonePayload(id: string, expenseId: string, owner = 'user-1'): any {
  return {
    trip: {
      _id: id,
      id,
      title: 'Goa 4D Coastal Escape',
      createdBy: owner,
      baseCurrency: 'INR',
      members: [{ userId: owner, isActive: true, role: 'admin' }],
      stops: [{ _id: 'stop_1', currency: 'INR' }],
    },
    travelPlan: {
      _id: 'plan_1',
      id: 'plan_1',
      tripId: id,
      itinerary: [{ day: 'Day 1' }],
      budgetOverview: { currency: 'INR', total: 100 },
      notes: '',
      travelGoals: [],
      flightDetails: [],
      accommodationDetails: [],
      transportDetails: [],
      packingList: [],
      checklist: [],
      documents: [],
      importantContacts: [],
    },
    expenses: [
      {
        _id: expenseId,
        tripId: id,
        stopId: 'stop_1',
        title: 'Planned: Stays',
        localCurrency: 'INR',
        baseCurrency: 'INR',
        amountLocal: 4000,
        amountBase: 4000,
        exchangeRateUsed: 1,
        paidBy: owner,
        splits: [{ userId: owner, amountLocal: 4000, amountBase: 4000 }],
      },
    ],
    clonedFromBlueprintSlug: 'goa-coastal-escape-a1b2',
    exchangeRateUsed: 1,
  };
}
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
    bindSyncAccount('user-1', true);
    useRegionStore.getState().setRegionCode('IN');
  });
  afterEach(() => bindSyncAccount(null));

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
    const payload = clonePayload('trip_cloned_9', 'exp_1');

    await hydrateClonedTripOffline(payload);

    expect(mockReconcileServerTrips).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          _id: 'trip_cloned_9',
          title: 'Goa 4D Coastal Escape',
        }),
      ],
      undefined,
    );
    expect(mockReconcileServerExpenses).toHaveBeenCalledWith('trip_cloned_9', [
      expect.objectContaining({ _id: 'exp_1', tripId: 'trip_cloned_9' }),
    ]);
    expect(mockSetSyncMetadata).toHaveBeenCalledWith(
      expect.stringContaining('travel_plan_cache_v2:trip_cloned_9:itinerary:'),
      expect.stringContaining('trip_cloned_9'),
    );
    expect(
      mockSetSyncMetadata.mock.calls.every(
        ([key]) => !String(key).startsWith('plan_'),
      ),
    ).toBe(true);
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
    const copied = clonePayload('trip_cloned_99', 'exp_99');
    delete copied.expenses[0].exchangeRateUsed;
    delete copied.expenses[0].paidBy;
    delete copied.expenses[0].splits;
    (communityApi.cloneBlueprint as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: copied,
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
      success: true,
      data: {
        blueprint: {
          ...mockSampleBlueprint,
          sourceTripId: 'trip_1',
          creatorUserId: 'user-1',
          visibility: 'PRIVATE_LINK',
        },
      },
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
  it('does not retain another owner private link in global or current offline cache, and rejects 403 before fallback', async () => {
    const { communityApi } = require('../services/api/community.api');
    const { MMKVStorage } = require('../core/storage/MMKVStorage');
    const privateLink = {
      ...mockSampleBlueprint,
      slug: 'private-link-a',
      creatorUserId: 'friend',
      visibility: 'PRIVATE_LINK',
    };
    MMKVStorage.setItem(
      'wakeru_community_detail_private-link-a',
      JSON.stringify({ ...privateLink, title: 'Old global private' }),
    );
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    (communityApi.getBySlug as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { blueprint: privateLink },
    });
    const view = renderHook(() => useBlueprintDetail('private-link-a'), {
      wrapper,
    });
    await waitFor(() =>
      expect(view.result.current.data?.title).toBe(privateLink.title),
    );
    expect(
      [...MMKVStorage.__store.keys()].filter(
        (k: string) => k.includes('snapshot') && k.includes('private-link-a'),
      ),
    ).toEqual([]);
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      statusCode: 403,
    });
    await act(async () => {
      await view.result.current.refetch();
    });
    expect(view.result.current.data).toBeUndefined();
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    await act(async () => {
      await view.result.current.refetch();
    });
    expect(view.result.current.data).toBeUndefined();
    expect(
      MMKVStorage.getString('wakeru_community_detail_private-link-a'),
    ).toContain('Old global private');
  });
  it('allows owned private offline proof only for same account/region and rejects after explicit deny', async () => {
    const { communityApi } = require('../services/api/community.api');
    const own = {
      ...mockSampleBlueprint,
      slug: 'own-private',
      creatorUserId: 'user-1',
      visibility: 'PRIVATE_LINK',
      title: 'Owner A private',
    };
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    (communityApi.getBySlug as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { blueprint: own },
    });
    const view = renderHook(() => useBlueprintDetail('own-private'), {
      wrapper,
    });
    await waitFor(() =>
      expect(view.result.current.data?.title).toBe('Owner A private'),
    );
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    await act(async () => {
      await view.result.current.refetch();
    });
    expect(view.result.current.data?.title).toBe('Owner A private');
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    act(() => bindSyncAccount('user-B', true));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    expect(view.result.current.data).toBeUndefined();
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      statusCode: 404,
    });
    act(() => bindSyncAccount('user-1', true));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    await act(async () => {
      await view.result.current.refetch();
    });
    expect(view.result.current.data).toBeUndefined();
  });
  it('never exposes an old-account delayed detail and permits only verified public region feed offline', async () => {
    const { communityApi } = require('../services/api/community.api');
    let release: (v: unknown) => void = () => {};
    const own = {
      ...mockSampleBlueprint,
      slug: 'delayed-private',
      creatorUserId: 'user-1',
      visibility: 'PRIVATE_LINK',
      title: 'Old account',
    };
    (communityApi.getBySlug as jest.Mock).mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        }),
    );
    (communityApi.getBySlug as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: {
        blueprint: {
          ...own,
          creatorUserId: 'user-B',
          title: 'Current account',
        },
      },
    });
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const view = renderHook(() => useBlueprintDetail('delayed-private'), {
      wrapper,
    });
    await waitFor(() =>
      expect(communityApi.getBySlug).toHaveBeenCalledTimes(1),
    );
    act(() => bindSyncAccount('user-B', true));
    await waitFor(() =>
      expect(view.result.current.data?.title).toBe('Current account'),
    );
    await act(async () => {
      release({ success: true, data: { blueprint: own } });
    });
    expect(view.result.current.data?.title).toBe('Current account');
    (communityApi.getFeed as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { blueprints: [mockSampleBlueprint], pagination: { page: 1 } },
    });
    const feed = renderHook(() => useCommunityBlueprints({ q: 'synthetic' }), {
      wrapper,
    });
    await waitFor(() =>
      expect(feed.result.current.data?.blueprints).toHaveLength(1),
    );
    (communityApi.getFeed as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    await act(async () => {
      await feed.result.current.refetch();
    });
    expect(feed.result.current.data?.blueprints).toHaveLength(1);
    (communityApi.getFeed as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { blueprints: [own], pagination: { page: 1 } },
    });
    await act(async () => {
      await feed.result.current.refetch();
    });
    await waitFor(() => expect(feed.result.current.data).toBeUndefined());
  });
  it('stops clone hydration after the account switches during the first repository await', async () => {
    let release: () => void = () => {};
    mockReconcileServerTrips.mockImplementationOnce(
      () =>
        new Promise<void>(r => {
          release = r;
        }),
    );
    const scope = currentCommunityScope();
    const pending = hydrateClonedTripOffline(
      clonePayload('stale-trip', 'stale-exp'),
      scope,
    );
    await waitFor(() =>
      expect(mockReconcileServerTrips).toHaveBeenCalledTimes(1),
    );
    bindSyncAccount('user-B', true);
    release();
    await expect(pending).rejects.toThrow();
    expect(mockReconcileServerExpenses).not.toHaveBeenCalled();
    expect(mockSetSyncMetadata).not.toHaveBeenCalled();
  });
  it('does not invent full ledger rows from actual sparse clone expense summaries', async () => {
    const payload = clonePayload('sparse-trip', 'sparse-exp');
    delete payload.expenses[0].exchangeRateUsed;
    delete payload.expenses[0].paidBy;
    delete payload.expenses[0].splits;
    await hydrateClonedTripOffline(payload);
    expect(mockReconcileServerTrips).toHaveBeenCalled();
    expect(mockReconcileServerExpenses).not.toHaveBeenCalled();
    expect(mockSetSyncMetadata).toHaveBeenCalledWith(
      expect.stringContaining('travel_plan_cache_v2:sparse-trip:itinerary:'),
      expect.any(String),
    );
  });
  it('rejects delayed clone acknowledgement after account change before any local write', async () => {
    const { communityApi } = require('../services/api/community.api');
    let release: (value: unknown) => void = () => {};
    (communityApi.cloneBlueprint as jest.Mock).mockImplementationOnce(
      () =>
        new Promise(r => {
          release = r;
        }),
    );
    const client = createTestQueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
    const wrapper = ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const view = renderHook(
      () => useCloneBlueprint('goa-coastal-escape-a1b2'),
      { wrapper },
    );
    let pending: Promise<unknown>;
    act(() => {
      pending = view.result.current
        .mutateAsync({ startDate: '2027-01-01', groupSize: 2 })
        .catch(e => e);
    });
    await waitFor(() =>
      expect(communityApi.cloneBlueprint).toHaveBeenCalledTimes(1),
    );
    act(() => bindSyncAccount('user-B', true));
    await act(async () => {
      release({ success: true, data: clonePayload('old-ack', 'old-exp') });
      await pending!;
    });
    expect(await pending!).toBeInstanceOf(Error);
    expect(mockReconcileServerTrips).not.toHaveBeenCalled();
    expect(mockSetSyncMetadata).not.toHaveBeenCalled();
  });
  it('does not overwrite an already stored trip or its drafts with an old clone receipt', async () => {
    mockGetTripById.mockResolvedValueOnce({
      id: 'existing-trip',
      syncStatus: 'PENDING',
    });
    await hydrateClonedTripOffline(
      clonePayload('existing-trip', 'existing-exp'),
    );
    expect(mockReconcileServerTrips).not.toHaveBeenCalled();
    expect(mockReconcileServerExpenses).not.toHaveBeenCalled();
    expect(mockSetSyncMetadata).not.toHaveBeenCalled();
  });
  it('does not reuse an owned private cached detail in another region', async () => {
    const { communityApi } = require('../services/api/community.api');
    const own = {
      ...mockSampleBlueprint,
      slug: 'region-private',
      creatorUserId: 'user-1',
      visibility: 'PRIVATE_LINK',
    };
    const client = createTestQueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const wrapper = ({ children }: any) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    (communityApi.getBySlug as jest.Mock).mockResolvedValueOnce({
      success: true,
      data: { blueprint: own },
    });
    const view = renderHook(() => useBlueprintDetail('region-private'), {
      wrapper,
    });
    await waitFor(() =>
      expect(view.result.current.data?.slug).toBe('region-private'),
    );
    (communityApi.getBySlug as jest.Mock).mockRejectedValueOnce({
      code: 'ERR_NETWORK',
    });
    act(() => useRegionStore.getState().setRegionCode('US'));
    await waitFor(() => expect(view.result.current.isError).toBe(true));
    expect(view.result.current.data).toBeUndefined();
  });
});
