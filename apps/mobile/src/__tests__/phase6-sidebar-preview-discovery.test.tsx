import React from 'react';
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
      deleteItem: jest.fn((k: string) => store.delete(k)),
    },
  };
});

jest.mock('../components/ui/Typography', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return {
    Typography: ({ children, ...rest }: any) =>
      ReactMock.createElement(Text, rest, children),
  };
});

jest.mock('../components/ui/BottomSheet', () => {
  const ReactMock = require('react');
  const { View, Text } = require('react-native');
  return {
    BottomSheet: ({ visible, title, footer, children, testID }: any) =>
      visible
        ? ReactMock.createElement(
            View,
            { testID },
            title ? ReactMock.createElement(Text, null, title) : null,
            children,
            footer,
          )
        : null,
  };
});

jest.mock('../components/ui/Button', () => {
  const ReactMock = require('react');
  const { Pressable, Text } = require('react-native');
  return {
    Button: ({ title, onPress, testID }: any) =>
      ReactMock.createElement(
        Pressable,
        { onPress, testID },
        ReactMock.createElement(Text, null, title),
      ),
  };
});

jest.mock('../components/ui/RetryErrorState', () => {
  const ReactMock = require('react');
  const { Pressable, Text, View } = require('react-native');
  return {
    RetryErrorState: ({ title, onRetry }: any) =>
      ReactMock.createElement(
        View,
        { testID: 'retry-error-state' },
        ReactMock.createElement(Text, null, title),
        onRetry
          ? ReactMock.createElement(
              Pressable,
              { onPress: onRetry },
              ReactMock.createElement(Text, null, 'Retry'),
            )
          : null,
      ),
  };
});

jest.mock('../components/common/GlobalLoader', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return function MockGlobalLoader({ message }: { message?: string }) {
    return ReactMock.createElement(
      Text,
      { testID: 'global-loader' },
      message || 'Loading...',
    );
  };
});

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return function MockAppIcon({ name }: { name: string }) {
    return ReactMock.createElement(Text, null, name);
  };
});

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, FlatList } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      FlatList,
      createAnimatedComponent: (Comp: any) => Comp,
    },
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useAnimatedScrollHandler: () => jest.fn(),
    interpolate: (v: number) => v,
    Extrapolation: { CLAMP: 'clamp' },
    withSpring: (v: number) => v,
  };
});

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('@react-native-clipboard/clipboard', () => ({
  __esModule: true,
  default: { setString: jest.fn(), getString: jest.fn().mockResolvedValue('') },
  setString: jest.fn(),
  getString: jest.fn().mockResolvedValue(''),
}));

jest.mock('@gorhom/bottom-sheet', () => {
  const { View, ScrollView } = require('react-native');
  return {
    __esModule: true,
    default: View,
    BottomSheetModal: View,
    BottomSheetBackdrop: View,
    BottomSheetScrollView: ScrollView,
    BottomSheetView: View,
  };
});

jest.mock('expo-linear-gradient', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    LinearGradient: ({ children, style }: any) =>
      ReactMock.createElement(View, { style }, children),
  };
});

jest.mock('@react-native-community/datetimepicker', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return function MockPicker(props: any) {
    return ReactMock.createElement(View, props);
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, bottom: 16, left: 0, right: 0 }),
}));

const mockSidebarPush = jest.fn();
let mockPathname = '/(app)/(tabs)/dashboard';
let mockSearchParams: Record<string, string | undefined> = {
  id: 'biz-draft-1',
};

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockSidebarPush,
    replace: jest.fn(),
    back: jest.fn(),
  }),
  usePathname: () => mockPathname,
  useLocalSearchParams: () => mockSearchParams,
  router: {
    push: jest.fn(),
    replace: jest.fn(),
    back: jest.fn(),
    setParams: jest.fn(),
  },
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#2563EB',
      primaryBg: '#EFF6FF',
      primaryBorder: '#BFDBFE',
      accent: '#2563EB',
      accentOn: '#FFFFFF',
      businessAccent: '#0F172A',
      businessAccentOn: '#FFFFFF',
      surface: '#FFFFFF',
      surfaceElevated: '#F8FAFC',
      surfaceMuted: '#F1F5F9',
      background: '#F8FAFC',
      card: '#FFFFFF',
      border: '#E2E8F0',
      borderLight: '#E2E8F0',
      textPrimary: '#0F172A',
      textSecondary: '#475569',
      textTertiary: '#94A3B8',
      textInverse: '#FFFFFF',
      white: '#FFFFFF',
      overlay: 'rgba(0,0,0,0.4)',
      positive: '#059669',
      negative: '#DC2626',
      success: '#059669',
      successBg: '#ECFDF5',
      successLight: '#D1FAE5',
      successBorder: '#A7F3D0',
      warning: '#D97706',
      warningBg: '#FFFBEB',
      danger: '#DC2626',
    },
  }),
}));

jest.mock('@tripsplit/design-system', () => {
  const actual = jest.requireActual('@tripsplit/design-system');
  return {
    ...actual,
    radius: { card: 20, button: 14 },
    tabularNumbersStyle: { fontVariant: ['tabular-nums'] },
  };
});

let mockActiveMode: 'customer' | 'vendor' = 'customer';
let mockMarketplaceEnabled = true;

jest.mock('../stores/auth.store', () => ({
  useAuthStore: (sel: (s: any) => any) =>
    sel({
      user: {
        id: 'user-1',
        displayName: 'Manish',
        roles: ['customer', 'vendor'],
        activeMode: mockActiveMode,
      },
    }),
  getUserRoles: (u: any) => u?.roles || ['customer'],
  getUserActiveMode: (u: any) => u?.activeMode || 'customer',
  isAdminUser: () => false,
}));

jest.mock('../hooks', () => ({
  useUnreadCount: () => ({ data: 2 }),
}));

jest.mock('../hooks/useUserJourneyState', () => ({
  useUserJourneyState: () => ({ isNewUser: false }),
}));

jest.mock('../components/navigation/ModeSwitchContext', () => ({
  useModeFlip: () => ({
    activeMode: mockActiveMode,
    hasVendorRole: true,
    isFlipping: false,
    switchModeWithFlip: jest.fn(),
  }),
}));

jest.mock('../hooks/usePlatformFlags', () => ({
  usePlatformFlags: () => ({
    marketplaceEnabled: mockMarketplaceEnabled,
    adsEnabled: true,
  }),
}));

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    selection: jest.fn(),
    success: jest.fn(),
  },
}));

jest.mock('../components/local/RegionSwitcherModal', () => ({
  RegionSwitcherButton: () => null,
}));

jest.mock(
  '../app/(app)/explore/business/components/BusinessHeroGallery',
  () => ({
    BusinessHeroGallery: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/BusinessHeaderOverview',
  () => ({
    BusinessHeaderOverview: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/BusinessHighlightsStrip',
  () => ({
    BusinessHighlightsStrip: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/BusinessServicesListView',
  () => ({
    BusinessServicesListView: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/ServiceDetailModal',
  () => ({
    ServiceDetailModal: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/BusinessOffersSection',
  () => ({
    BusinessOffersSection: () => null,
  }),
);
jest.mock(
  '../app/(app)/explore/business/components/BusinessReviewsSection',
  () => ({
    BusinessReviewsSection: () => null,
  }),
);
jest.mock('../components/local/BookingRequestModal', () => ({
  BookingRequestModal: () => null,
}));
jest.mock('../components/local/CreateReviewModal', () => ({
  CreateReviewModal: () => null,
}));
jest.mock('../components/local/PriceDetailsAccordion', () => ({
  PriceDetailsAccordion: () => null,
}));
jest.mock('../components/local/ReportBusinessModal', () => ({
  ReportBusinessModal: () => null,
}));
jest.mock('../components/local/VenueLocationMapCard', () => ({
  VenueLocationMapCard: () => null,
}));

let mockPublicBiz: any = null;
let mockPublicLoading = false;
let mockPublicError: any = null;
let mockVendorBiz: any = null;
let mockVendorLoading = false;
let mockVendorError: any = null;

jest.mock('../hooks/useLocal', () => ({
  useBusinessDetail: () => ({
    data: mockPublicBiz,
    isLoading: mockPublicLoading,
    error: mockPublicError,
    refetch: jest.fn(),
  }),
  useVendorBusinessDetail: () => ({
    data: mockVendorBiz,
    isLoading: mockVendorLoading,
    error: mockVendorError,
    refetch: jest.fn(),
  }),
  useBusinessServices: () => ({ data: [] }),
  useVendorServices: () => ({ data: [] }),
  useBusinessOffers: () => ({ data: [] }),
  useBusinessReviews: () => ({ data: [] }),
  useReviewsSummary: () => ({ data: null }),
  useRecordInteraction: () => ({ mutate: jest.fn() }),
  useVendorSession: () => ({
    data: { hasVendorAccount: true, vendor: { id: 'v-1' } },
  }),
  useVendorBusinesses: () => ({ data: [] }),
  useStartTravelerConversation: () => ({ mutateAsync: jest.fn() }),
  useMasterBootstrap: () => {
    const {
      getOfflineMasterBootstrapFallback,
      filterActiveSorted,
      resolveMasterLabel,
    } = require('../constants/masterFallback');
    const bootstrap = getOfflineMasterBootstrapFallback('IN');
    return {
      bootstrap,
      discoverFilters: bootstrap.discoverFilters,
      allOptionsById: bootstrap.allOptionsById,
      activeBusinessCategories: filterActiveSorted(
        bootstrap.businessCategories,
      ),
      activePriceUnits: filterActiveSorted(bootstrap.priceUnits),
      activeDestinations: filterActiveSorted(bootstrap.destinations),
      blueprintsBySlug: {},
      cancellationPolicies: filterActiveSorted(bootstrap.cancellationPolicies),
      kycDocTypesForRegion: filterActiveSorted(bootstrap.kycDocumentTypes),
      resolveLabel: (entry: any, locale?: string, fb?: string) =>
        typeof entry === 'string'
          ? resolveMasterLabel(
              bootstrap.allOptionsById[entry],
              locale,
              fb || entry,
            )
          : resolveMasterLabel(entry, locale, fb),
      getOptionById: (id: string, kind?: string) =>
        (kind && bootstrap.allOptionsById[`${kind}:${id}`]) ||
        bootstrap.allOptionsById[id],
      isLoading: false,
      isFetching: false,
      refetch: jest.fn(),
    };
  },
  useDiscoverFilters: () => {
    const {
      getOfflineMasterBootstrapFallback,
      filterActiveSorted,
      resolveMasterLabel,
    } = require('../constants/masterFallback');
    const bootstrap = getOfflineMasterBootstrapFallback('IN');
    const filters = bootstrap.discoverFilters;
    return {
      filters,
      priceBuckets: filterActiveSorted(filters.priceBuckets),
      categoryFilters: filters.categoryFilters,
      ratingThresholds: filterActiveSorted(filters.ratingThresholds),
      sortOptions: filterActiveSorted(filters.sortOptions),
      quickFilters: filterActiveSorted(filters.quickFilters),
      radiusOptionsKm: filters.radiusOptionsKm,
      allOptionsById: bootstrap.allOptionsById,
      resolveLabel: (entry: any, locale?: string, fb?: string) =>
        typeof entry === 'string'
          ? resolveMasterLabel(
              bootstrap.allOptionsById[entry],
              locale,
              fb || entry,
            )
          : resolveMasterLabel(entry, locale, fb),
      getOptionById: (id: string, kind?: string) =>
        (kind && bootstrap.allOptionsById[`${kind}:${id}`]) ||
        bootstrap.allOptionsById[id],
      isLoading: false,
      isFetching: false,
      refetch: jest.fn(),
    };
  },
}));

import { AppSidebar } from '../components/ui/AppSidebar';
import {
  ExploreFilterSheet,
  DEFAULT_EXPLORE_FILTERS,
  applyExploreFilters,
} from '../app/(app)/explore/components/ExploreFilterSheet';
import { BentoSearchCard } from '../app/(app)/explore/components/BentoSearchCard';
import { UniversalServiceCard } from '../components/local/UniversalServiceCard';
import BusinessDetailScreen from '../app/(app)/explore/business/[id]';

describe('Phase 6 Sidebar Isolation, Discovery Filters, Split Pricing & Business Preview', () => {
  it('hides Explore completely in Traveler mode and renders strictly Business items in Business mode even if marketplace flag is false', () => {
    mockActiveMode = 'customer';
    mockPathname = '/(app)/(tabs)/dashboard';
    mockMarketplaceEnabled = true;

    const travelerTree = render(
      <AppSidebar
        open
        collapsed={false}
        isDesktop
        onClose={jest.fn()}
        onToggleCollapsed={jest.fn()}
      />,
    );

    expect(travelerTree.queryByText('Explore Local')).toBeNull();
    expect(travelerTree.getByText('Home')).toBeTruthy();
    for (const group of ['Trips', 'Finance', 'Discover', 'Profile']) {
      expect(
        travelerTree.getByText(new RegExp('^' + group + ' ·')),
      ).toBeTruthy();
    }
    expect(travelerTree.getByText('Achievements')).toBeTruthy();
    expect(travelerTree.getByText('My Trips')).toBeTruthy();
    expect(travelerTree.getByText('My Bookings')).toBeTruthy();

    for (const [label, route] of [
      ['Home', '/dashboard'],
      ['My Trips', '/home'],
      ['Transactions', '/finance/transactions'],
      ['Profile', '/profile'],
    ]) {
      fireEvent.press(travelerTree.getByText(label));
      expect(mockSidebarPush).toHaveBeenLastCalledWith(route);
    }

    mockActiveMode = 'vendor';
    mockPathname = '/(app)/(business-tabs)/home';
    mockMarketplaceEnabled = false;

    const businessTree = render(
      <AppSidebar
        open
        collapsed={false}
        isDesktop
        onClose={jest.fn()}
        onToggleCollapsed={jest.fn()}
      />,
    );

    expect(businessTree.getByText('Business Cockpit')).toBeTruthy();
    expect(businessTree.getByText('Bookings & Requests')).toBeTruthy();
    expect(businessTree.getByText('Businesses & Services')).toBeTruthy();
    expect(businessTree.getByText('Organization Portfolio')).toBeTruthy();
    expect(businessTree.getByText('Customer Inbox')).toBeTruthy();
    expect(businessTree.getByText('Wallet, Payouts & GST')).toBeTruthy();
    expect(businessTree.getByText('Business Account & KYC')).toBeTruthy();
    expect(businessTree.getByText('Add Business')).toBeTruthy();

    // Zero Traveler items leak into Business sidebar
    expect(businessTree.queryByText('My Trips')).toBeNull();
    expect(businessTree.queryByText('Personal Finance')).toBeNull();
    expect(businessTree.queryByText('Friends')).toBeNull();
    expect(businessTree.queryByText('Settlements')).toBeNull();
    expect(businessTree.queryByText('Achievements')).toBeNull();
    expect(businessTree.queryByText('My Bookings')).toBeNull();
    expect(businessTree.queryByText('Explore Local')).toBeNull();
  });

  it('supports category-adaptive ExploreFilterSheet filters, live match count, and zero-match recovery', () => {
    const sampleListings: any[] = [
      {
        id: 'stay-1',
        businessName: 'Palm Grove Resort',
        category: 'resort',
        rating: 4.7,
        priceMinor: 350000,
        isVerified: true,
        amenities: ['Wi-Fi', 'Breakfast Included', 'Pool'],
        services: [
          { id: 's1', basePriceMinor: 350000, attributes: { hasWifi: true } },
        ],
      },
      {
        id: 'cab-1',
        businessName: 'Goa Fast SUV',
        category: 'cab',
        rating: 4.3,
        priceMinor: 180000,
        isVerified: true,
        services: [
          {
            id: 's2',
            serviceName: 'AC SUV Zero Deposit',
            basePriceMinor: 180000,
          },
        ],
      },
      {
        id: 'tour-1',
        businessName: 'Sunset Kayaking Tour',
        category: 'tour_operator',
        rating: 4.9,
        priceMinor: 120000,
        isVerified: false,
        description: 'Evening sunset tour with English guide',
      },
    ];

    const stayMatches = applyExploreFilters(sampleListings, {
      filters: {
        ...DEFAULT_EXPLORE_FILTERS,
        category: 'stay',
        stayAmenities: ['wifi', 'pool'],
      },
      activeMode: 'destination',
      effectiveCoords: { lat: 15.3, lng: 74.1 },
    });
    expect(stayMatches.map(b => b.id)).toEqual(['stay-1']);

    const cabMatches = applyExploreFilters(sampleListings, {
      filters: {
        ...DEFAULT_EXPLORE_FILTERS,
        category: 'rental',
        vehicleClasses: ['suv', 'zero_deposit'],
      },
      activeMode: 'destination',
      effectiveCoords: { lat: 15.3, lng: 74.1 },
    });
    expect(cabMatches.map(b => b.id)).toEqual(['cab-1']);

    const emptyMatches = applyExploreFilters(sampleListings, {
      filters: {
        ...DEFAULT_EXPLORE_FILTERS,
        category: 'stay',
        stayAmenities: ['smart_lock'],
      },
      activeMode: 'destination',
      effectiveCoords: { lat: 15.3, lng: 74.1 },
    });
    expect(emptyMatches).toHaveLength(0);

    const onUpdateFilters = jest.fn();
    const onResetFilters = jest.fn();
    const sheetTree = render(
      <ExploreFilterSheet
        visible
        onClose={jest.fn()}
        filters={{ ...DEFAULT_EXPLORE_FILTERS, category: 'stay' }}
        onUpdateFilters={onUpdateFilters}
        onResetFilters={onResetFilters}
        isNearbyMode
        resultsCount={stayMatches.length}
      />,
    );

    expect(sheetTree.getByTestId('filter-section-stays')).toBeTruthy();
    expect(sheetTree.queryByTestId('filter-section-transport')).toBeNull();
    expect(sheetTree.getByText('Show 1 Results')).toBeTruthy();

    fireEvent.press(sheetTree.getByText('Reset'));
    expect(onResetFilters).toHaveBeenCalledTimes(1);
  });

  it('explore price presets match only explicit currency and price sort preserves cross-currency positions', () => {
    const listing = (
      id: string,
      currency: string | undefined,
      priceMinor: number,
    ): any => ({
      id,
      businessName: id,
      category: 'hotel',
      currency,
      priceMinor,
    });
    const source = [
      listing('JPY-hi', 'JPY', 1800),
      listing('KWD', 'KWD', 1500),
      listing('unknown', undefined, 1200),
      listing('JPY-lo', 'JPY', 1200),
      listing('INR', 'INR', 1500),
    ];
    const options = {
      filters: { ...DEFAULT_EXPLORE_FILTERS, priceRange: 'budget' as const },
      activeMode: 'destination' as const,
      effectiveCoords: { lat: 0, lng: 0 },
      priceBuckets: [
        {
          id: 'budget',
          slug: 'budget',
          label: 'Budget',
          isActive: true,
          sortOrder: 0,
          minMinor: 1000,
          maxMinor: 2000,
        },
      ],
    };
    expect(
      applyExploreFilters(source, { ...options, priceCurrency: 'JPY' })
        .map(b => b.id)
        .sort(),
    ).toEqual(['JPY-hi', 'JPY-lo']);
    expect(applyExploreFilters(source, options)).toEqual([]);
    const ranked = applyExploreFilters(source, {
      ...options,
      filters: { ...DEFAULT_EXPLORE_FILTERS, sortBy: 'price_asc' },
    });
    expect(ranked.map(b => b.id)).toEqual([
      'JPY-lo',
      'KWD',
      'unknown',
      'JPY-hi',
      'INR',
    ]);
  });

  it('listing card displays exact JPY and KWD rather than default INR, and unknown service price remains unavailable', () => {
    for (const [currency, minor, expected] of [
      ['JPY', 12345, 'JPY 12,345'],
      ['KWD', 12345, 'KWD 12.345'],
      ['INR', 12345, 'INR 123.45'],
    ] as const) {
      const tree = render(
        <UniversalServiceCard
          variant="editorial"
          business={
            {
              id: 'fixture-biz',
              businessName: 'Synthetic listing',
              category: 'hotel',
            } as any
          }
          service={
            {
              id: 'fixture-service',
              serviceName: 'Synthetic room',
              serviceType: 'room',
              basePriceMinor: minor,
              currency,
            } as any
          }
          onPress={jest.fn()}
        />,
      );
      expect(tree.getByText(expected)).toBeTruthy();
      tree.unmount();
    }
    const unknown = render(
      <UniversalServiceCard
        variant="editorial"
        business={
          {
            id: 'fixture-biz',
            businessName: 'Synthetic listing',
            category: 'hotel',
            priceMinor: 50000,
            currency: 'INR',
          } as any
        }
        service={
          {
            id: 'unknown-service',
            serviceName: 'Unknown price room',
            serviceType: 'room',
            basePriceMinor: 12345,
          } as any
        }
        onPress={jest.fn()}
      />,
    );
    expect(unknown.getByText('Price unavailable')).toBeTruthy();
  });

  it('calculates per-person group split prices cleanly and formats compact 360dp Bento date ranges', () => {
    const splitCardTree = render(
      <UniversalServiceCard
        variant="editorial"
        business={
          {
            id: 'biz-split',
            businessName: 'Blue Water Villa',
            category: 'resort',
            city: 'Goa',
            reviewCount: 12,
            rating: 4.8,
          } as any
        }
        service={
          {
            id: 'svc-split',
            businessId: 'biz-split',
            serviceName: 'Entire 4BR Villa',
            serviceType: 'room',
            basePriceMinor: 400000,
            currency: 'INR',
          } as any
        }
        splitCount={4}
        showPerPerson={true}
        onPress={jest.fn()}
      />,
    );

    expect(splitCardTree.getByText('INR 1,000.00')).toBeTruthy();
    expect(
      splitCardTree.getByText('/person · estimated split 4 ways'),
    ).toBeTruthy();

    const bentoTree = render(
      <BentoSearchCard
        searchQuery=""
        onSearchChange={jest.fn()}
        activeMode="nearby"
        selectedCity="Goa"
        selectedCategory="stay"
        searchState={{
          checkInDate: new Date('2026-12-25T00:00:00Z'),
          checkOutDate: new Date('2026-12-28T00:00:00Z'),
          guests: 4,
          units: 1,
          slotWindow: 'Anytime',
        }}
        onChangeSearchState={jest.fn()}
        activeFilterCount={0}
        onOpenFilterModal={jest.fn()}
        onPressSearch={jest.fn()}
        onToggleMode={jest.fn()}
      />,
    );

    expect(bentoTree.getByText('Dec 25–28')).toBeTruthy();
  });

  it('recovers from failed public lookup via vendor preview fallback without infinite loader and shows RetryErrorState when missing', () => {
    mockSearchParams = { id: 'biz-draft-1', preview: 'vendor' };
    mockPublicBiz = null;
    mockPublicLoading = false;
    mockPublicError = new Error('Not approved yet');
    mockVendorBiz = {
      id: 'biz-draft-1',
      businessName: 'Draft Lakeside Stay',
      category: 'homestay',
      city: 'Udaipur',
      vendorId: 'v-1',
    };
    mockVendorLoading = false;
    mockVendorError = null;

    const previewTree = render(<BusinessDetailScreen />);
    expect(previewTree.queryByTestId('global-loader')).toBeNull();
    expect(previewTree.getByTestId('vendor-preview-mode-banner')).toBeTruthy();
    expect(
      previewTree.getByText('Vendor Preview — Traveler View'),
    ).toBeTruthy();
    expect(previewTree.getByText('Preview Only')).toBeTruthy();
    expect(previewTree.queryByText('Book Now →')).toBeNull();

    // Missing both public and vendor business renders RetryErrorState instead of infinite spinner
    mockVendorBiz = null;
    mockVendorError = new Error('Not found');
    const errorTree = render(<BusinessDetailScreen />);
    expect(errorTree.queryByTestId('global-loader')).toBeNull();
    expect(errorTree.getByTestId('retry-error-state')).toBeTruthy();
  });
});
