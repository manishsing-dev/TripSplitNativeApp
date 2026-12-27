import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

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
      getNumber: jest.fn((k: string) => {
        const raw = store.get(k);
        return raw !== undefined ? Number(raw) : undefined;
      }),
      setNumber: jest.fn((k: string, v: number) => store.set(k, String(v))),
      getBoolean: jest.fn((k: string) => {
        const raw = store.get(k);
        return raw !== undefined ? raw === 'true' : undefined;
      }),
      setBoolean: jest.fn((k: string, v: boolean) => store.set(k, String(v))),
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

jest.mock('../components/ui/GlassCard', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return {
    GlassCard: ({ children, style }: any) =>
      ReactMock.createElement(View, { style }, children),
  };
});

jest.mock('../components/ui', () => {
  const ReactMock = require('react');
  const { Pressable, Text, View } = require('react-native');
  return {
    Card: ({ children }: any) => ReactMock.createElement(View, null, children),
    EmptyState: ({ title }: any) => ReactMock.createElement(Text, null, title),
    SectionHeader: ({ title }: any) =>
      ReactMock.createElement(Text, null, title),
    StatusChip: ({ label }: any) => ReactMock.createElement(Text, null, label),
    ChecklistRow: ({ label, title }: any) =>
      ReactMock.createElement(Text, null, label || title),
    RetryErrorState: ({ onRetry }: any) =>
      ReactMock.createElement(
        Pressable,
        { onPress: onRetry },
        ReactMock.createElement(Text, null, 'Retry'),
      ),
    Skeleton: () => ReactMock.createElement(View, null),
    StatCard: ({ label, value }: any) =>
      ReactMock.createElement(Text, null, `${label}:${value}`),
    Badge: ({ label }: any) => ReactMock.createElement(Text, null, label),
  };
});

jest.mock('react-native-gesture-handler', () => {
  const ReactMock = require('react');
  const { View, ScrollView } = require('react-native');
  return {
    GestureHandlerRootView: View,
    ScrollView,
    PanGestureHandler: View,
    TapGestureHandler: View,
    State: {},
    Directions: {},
  };
});

jest.mock('@gorhom/bottom-sheet', () => {
  const ReactMock = require('react');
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

jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({
    invalidateQueries: jest.fn(),
  }),
}));

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View, Pressable } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(View, { style, ...rest }, children),
      createAnimatedComponent: (Comp: any) => Comp,
    },
    useSharedValue: (initial: number) => ({ value: initial }),
    useAnimatedStyle: (fn: () => any) => fn(),
    useReducedMotion: () => false,
    withSpring: (val: number) => val,
    withTiming: (val: number) => val,
    Easing: { in: (e: any) => e, out: (e: any) => e, cubic: (v: number) => v },
    interpolate: (val: number) => val,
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

jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  MediaTypeOptions: { Images: 'Images' },
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), back: jest.fn(), setParams: jest.fn() },
}));

jest.mock('@react-native-community/datetimepicker', () => {
  const ReactMock = require('react');
  const { View } = require('react-native');
  return function MockDateTimePicker(props: any) {
    return ReactMock.createElement(View, props);
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    typography: { fontFamily: { preset: 'system' } },
    spacing: { '1': 4, '2': 8, '3': 12, '4': 16 },
    borderRadius: { sm: 6, md: 10, lg: 14, xl: 20 },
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
      success: '#059669',
      successBg: '#ECFDF5',
      successBorder: '#A7F3D0',
      warning: '#D97706',
      warningBg: '#FFFBEB',
      warningLight: '#FDE68A',
      danger: '#DC2626',
      dangerBg: '#FEF2F2',
      dangerLight: '#FECACA',
      info: '#0284C7',
      infoBg: '#F0F9FF',
      infoLight: '#BAE6FD',
      black: '#000000',
      negative: '#DC2626',
      positive: '#059669',
    },
  }),
}));

jest.mock('@tripsplit/design-system', () => {
  const actual = jest.requireActual('@tripsplit/design-system');
  const ReactMock = require('react');
  return {
    ...actual,
    BusinessThemeScope: ({ children }: any) =>
      ReactMock.createElement(ReactMock.Fragment, null, children),
  };
});

jest.mock('../components/common/AppIcon', () => {
  const ReactMock = require('react');
  const { Text } = require('react-native');
  return function MockAppIcon({ name }: { name: string }) {
    return ReactMock.createElement(Text, null, name);
  };
});

jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    success: jest.fn(),
    selection: jest.fn(),
  },
}));

jest.mock('../utils/toast', () => ({
  showToast: {
    success: jest.fn(),
    error: jest.fn(),
    info: jest.fn(),
  },
}));

jest.mock('../utils/dialog', () => ({
  appAlert: jest.fn(),
}));

jest.mock('../state/auth.store', () => ({
  useAuthStore: Object.assign(
    jest.fn((sel?: (s: any) => any) => {
      const state = {
        user: { id: 'u-1', name: 'Test User' },
        isAuthenticated: true,
      };
      return sel ? sel(state) : state;
    }),
    { getState: () => ({ user: { id: 'u-1' }, isAuthenticated: true }) },
  ),
}));

jest.mock('../services/api/client', () => ({
  apiClient: { setRegionCode: jest.fn() },
}));

jest.mock('../services/api/users.api', () => ({
  usersApi: { uploadAvatar: jest.fn() },
}));

jest.mock('../services/api/local/master.api', () => ({
  localMasterApi: {
    getPriceUnits: jest.fn().mockResolvedValue({ data: [] }),
  },
}));

const mockUpsertSlots = jest.fn().mockResolvedValue({});
const mockUpdateOrg = jest.fn().mockResolvedValue({});

jest.mock('../hooks/useLocal', () => ({
  useVendorServiceTimeSlots: () => ({
    data: [
      {
        id: 'slot-1',
        serviceId: 'svc-tour-1',
        date: '2026-12-10',
        startTime: '09:00',
        endTime: '12:00',
        totalCapacity: 12,
        bookedCount: 3,
        isAvailable: true,
      },
    ],
    isLoading: false,
  }),
  useUpsertVendorTimeSlots: () => ({
    mutateAsync: mockUpsertSlots,
    isPending: false,
  }),
  useVendorOrganization: () => ({
    data: {
      id: 'org-1',
      legalName: 'Kayon Hospitality Pvt Ltd',
      displayName: 'Kayon Group',
      bio: 'Curated eco hospitality',
      yearsActive: 3,
      legalStatus: 'VERIFIED',
      aggregateRating: 4.9,
      totalVerifiedReviews: 120,
      businesses: [{ id: 'biz-1', businessName: 'The Kayon Resort' }],
    },
    isLoading: false,
    isRefetching: false,
    error: null,
    refetch: jest.fn(),
  }),
  useUpdateVendorOrganization: () => ({
    mutateAsync: mockUpdateOrg,
    isPending: false,
  }),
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
}));

import { UniversalServiceCard } from '../components/local/UniversalServiceCard';
import { BentoSearchCard } from '../app/(app)/explore/components/BentoSearchCard';
import { PriceDetailsAccordion } from '../components/local/PriceDetailsAccordion';
import { BookingVoucherPass } from '../app/(app)/bookings/components/BookingVoucherPass';
import { offlineVoucherVault } from '../services/local/offlineVoucherVault';
import { bindSyncAccount } from '../db/sessionEpoch';
import { useWishlistStore } from '../stores/wishlist.store';
import { getRegionMeta, useRegionStore } from '../stores/region.store';
import { TimeSlotManagerSection } from '../app/(app)/vendor/business/components/TimeSlotManagerSection';
import VendorOrganizationScreen from '../app/(app)/vendor/organization';
import { ServiceFacilityForm } from '../components/vendor/ServiceFacilityForm';
import { MasterUnitDropdown } from '../components/vendor/MasterUnitDropdown';
import { VendorHomeCockpit } from '../components/vendor/VendorHomeCockpit';
import { LiveListingPreviewBanner } from '../components/vendor/LiveListingPreviewBanner';
import { BookingCard } from '../components/local/BookingCard';
import { BookingRequestSheet } from '../components/local/BookingRequestSheet';
import { getServiceTypeOptionsForCategory } from '../constants/serviceCatalog';
import { resolveMediaUri } from '../utils/formatters';
import { normalizeApiError, stripInternalErrorTraces } from '../utils/error';
import type { ServiceBlueprint } from '../types/local.types';

function makeBlueprint(overrides: Partial<ServiceBlueprint>): ServiceBlueprint {
  return {
    id: 'bp-1',
    masterItemId: 'mi-1',
    masterItemSlug: 'hotel',
    schedulingMode: 'DATE_RANGE',
    pricingModel: 'PER_DURATION',
    fulfillmentMode: 'QR_CHECKIN',
    bookingFlowMode: 'INSTANT_BOOK',
    requiredKycDocs: [],
    vendorFormSchema: { fields: [] },
    travelerFormSchema: { fields: [] },
    cancellationDefault: 'FLEXIBLE',
    version: 1,
    isActive: true,
    ...overrides,
  };
}

import { MMKVStorage } from '../core/storage/MMKVStorage';

describe('Phase 5 Editorial UI, Offline Vault & Vendor Controls', () => {
  beforeEach(() => {
    (
      MMKVStorage as unknown as { __store: Map<string, string> }
    ).__store.clear();
    useWishlistStore.setState({ favoriteIds: [] });
    useRegionStore.setState({ regionCode: 'IN' });
    jest.clearAllMocks();
  });

  it('renders UniversalServiceCard across Hotel (editorial), Taxi (fallback image), and Tour (immersive) and toggles wishlist', () => {
    const onPress = jest.fn();

    const hotelTree = render(
      <UniversalServiceCard
        variant="editorial"
        business={{
          id: 'biz-hotel-1',
          vendorId: 'v-1',
          businessName: 'The Kayon Resort',
          category: 'hotel',
          address: 'Jalan Raya Bresela, Payangan',
          city: 'Ubud',
          country: 'Indonesia',
          status: 'active',
          rating: 4.8,
          reviewCount: 320,
          verificationStatus: 'VERIFIED',
          priceMinor: 1500000,
          currency: 'INR',
          media: [
            {
              id: 'm1',
              businessId: 'biz-hotel-1',
              url: 'https://cdn.example.com/kayon.jpg',
              mediaType: 'cover',
              sortOrder: 0,
              moderationStatus: 'APPROVED',
              createdAt: '2026-12-01T00:00:00Z',
            },
          ],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        }}
        service={{
          id: 'svc-hotel-1',
          businessId: 'biz-hotel-1',
          name: 'Ocean View Suite',
          serviceType: 'hotel',
          priceMinor: 1500000,
          basePriceMinor: 1500000,
          currency: 'INR',
          capacity: 2,
          status: 'published',
          attributes: { bedType: 'King bed', breakfastIncluded: true },
          createdAt: '2026-12-01T00:00:00Z',
        }}
        blueprint={makeBlueprint({
          id: 'bp-stay',
          masterItemSlug: 'hotel',
          schedulingMode: 'DATE_RANGE',
          fulfillmentMode: 'QR_CHECKIN',
        })}
        onPress={onPress}
      />,
    );

    expect(hotelTree.getByText('Ocean View Suite')).toBeTruthy();
    expect(hotelTree.getByText('2 guests')).toBeTruthy();
    expect(hotelTree.getByText('King bed')).toBeTruthy();
    expect(hotelTree.getByText('Reserve Room')).toBeTruthy();

    fireEvent.press(hotelTree.getByLabelText('Save to wishlist'));
    expect(useWishlistStore.getState().isFavorite('svc-hotel-1')).toBe(true);

    const taxiFallbackTree = render(
      <UniversalServiceCard
        variant="editorial"
        business={{
          id: 'biz-taxi-1',
          vendorId: 'v-2',
          businessName: 'Goa Airport Cabs',
          category: 'taxi',
          address: 'Dabolim Airport Gate 2',
          city: 'Goa',
          country: 'India',
          status: 'active',
          verificationStatus: 'VERIFIED',
          priceMinor: 180000,
          currency: 'INR',
          media: [],
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        }}
        blueprint={makeBlueprint({
          id: 'bp-taxi',
          masterItemSlug: 'taxi',
          schedulingMode: 'ROUTE_DISPATCH',
          pricingModel: 'BASE_PLUS_DISTANCE',
          fulfillmentMode: 'OTP_START_END',
        })}
        onPress={onPress}
      />,
    );

    expect(taxiFallbackTree.getByText('Goa Airport Cabs')).toBeTruthy();
    expect(taxiFallbackTree.getByText('Book Ride')).toBeTruthy();

    const tourImmersiveTree = render(
      <UniversalServiceCard
        variant="immersive"
        business={{
          id: 'biz-tour-1',
          vendorId: 'v-3',
          businessName: 'Heritage Walk & Kayaking',
          category: 'tour_guide',
          address: 'Laxman Jhula Road',
          city: 'Rishikesh',
          country: 'India',
          status: 'active',
          verificationStatus: 'VERIFIED',
          priceMinor: 250000,
          currency: 'INR',
          createdAt: '2026-12-01T00:00:00Z',
          updatedAt: '2026-12-01T00:00:00Z',
        }}
        blueprint={makeBlueprint({
          id: 'bp-tour',
          masterItemSlug: 'tour_guide',
          schedulingMode: 'TIME_SLOT',
          pricingModel: 'PER_PERSON_OR_UNIT',
          fulfillmentMode: 'QR_CHECKIN',
        })}
        onPress={onPress}
      />,
    );

    expect(
      tourImmersiveTree.getByText('Heritage Walk & Kayaking'),
    ).toBeTruthy();
    expect(tourImmersiveTree.getByText('Select Slot')).toBeTruthy();
  });

  it('renders BentoSearchCard controls and handles search press', () => {
    const onPressSearch = jest.fn();
    const { getByText, getByLabelText } = render(
      <BentoSearchCard
        searchQuery="Bali"
        onSearchChange={jest.fn()}
        activeMode="destination"
        selectedCity="Bali"
        selectedCategory="STAY"
        searchState={{
          checkInDate: new Date('2026-12-20T00:00:00Z'),
          checkOutDate: new Date('2026-12-24T00:00:00Z'),
          guests: 2,
          units: 1,
          slotWindow: 'Morning (09:00)',
        }}
        onChangeSearchState={jest.fn()}
        activeTripTitle="Bali Winter Group"
        onClearTrip={jest.fn()}
        activeFilterCount={1}
        onOpenFilterModal={jest.fn()}
        onPressSearch={onPressSearch}
        onToggleMode={jest.fn()}
      />,
    );

    expect(getByText('Where to?')).toBeTruthy();
    expect(getByText('Bali Winter Group')).toBeTruthy();
    fireEvent.press(getByLabelText('Search marketplace'));
    expect(onPressSearch).toHaveBeenCalledTimes(1);
  });

  it('renders PriceDetailsAccordion with Platform Fee ₹0 and locked hold countdown', () => {
    const { getByText, getAllByText, getByLabelText, queryByText } = render(
      <PriceDetailsAccordion
        defaultExpanded
        isLockedHold
        holdCountdownText="14:22"
        breakdown={{
          unitPriceMinor: 500000,
          unitLabel: 'room',
          unitsCount: 1,
          durationCount: 2,
          durationLabel: 'nights',
          subtotalMinor: 1000000,
          taxMinor: 120000,
          discountMinor: 0,
          platformFeeMinor: 0,
          convenienceFeeMinor: 0,
          totalMinor: 1120000,
          travelerPaysMinor: 1120000,
          currency: 'INR',
        }}
      />,
    );

    expect(getByText('Price Details')).toBeTruthy();
    expect(getByText('Platform Fee: INR 0.00')).toBeTruthy();
    expect(getByText('14:22')).toBeTruthy();
    expect(getByText('Locked Total')).toBeTruthy();
    expect(getAllByText('INR 11,200.00').length).toBeGreaterThanOrEqual(1);

    fireEvent.press(getByLabelText('Toggle price details'));
    expect(queryByText('Taxes & GST')).toBeNull();
  });

  it('retains safe booking reference offline but never persists or displays unprovisioned credentials', () => {
    bindSyncAccount('synthetic-traveler', true);
    const bookingPayload = {
      id: 'bk-901',
      bookingReference: 'WK-778899',
      businessId: 'biz-1',
      businessName: 'Himalayan Cab Co',
      travelerHash: 'th-1',
      status: 'CONFIRMED' as const,
      priceSnapshotMinor: 250000,
      currency: 'INR',
      bookingDate: '2026-12-15',
      createdAt: '2026-12-03T00:00:00Z',
      reservation: {
        id: 'res-901',
        bookingRequestId: 'bk-901',
        bookingReference: 'WK-778899',
        businessId: 'biz-1',
        status: 'CONFIRMED' as const,
        priceSnapshotMinor: 250000,
        currency: 'INR',
        bookingDate: '2026-12-15',
        createdAt: '2026-12-03T00:00:00Z',
        vendorConfirmedAt: '2026-12-03T00:00:00Z',
      },
      fulfillmentPayload: {
        mode: 'OTP_START_END' as const,
        vaultPin: '8842',
        rideStartOtp: '4921',
        qrReference: 'WK-778899',
      },
    };

    offlineVoucherVault.saveBookings([bookingPayload]);
    const restored = offlineVoucherVault.getBookingDetail('bk-901');
    expect(restored).toBeTruthy();
    expect(restored?._isOfflineCached).toBe(true);
    expect(restored?.fulfillmentPayload).toBeUndefined();
    expect(restored?.bookingReference).toBe('WK-778899');

    const { getByText, queryByText } = render(
      <BookingVoucherPass booking={bookingPayload} isOfflineSaved />,
    );
    expect(getByText('Saved Offline')).toBeTruthy();
    expect(getByText('CHECK-IN CREDENTIAL UNAVAILABLE')).toBeTruthy();
    expect(queryByText('4921')).toBeNull();
    expect(queryByText('8842')).toBeNull();
    expect(queryByText('QR CHECK-IN REFERENCE')).toBeNull();
    bindSyncAccount(null);
  });

  it('accepted booking without actual reservation cannot render a fabricated credential or reference', () => {
    bindSyncAccount('synthetic-traveler', true);
    const { queryByText } = render(
      <BookingVoucherPass
        booking={
          {
            id: 'booking-no-voucher',
            status: 'ACCEPTED',
            currency: 'KWD',
            priceSnapshotMinor: 12345,
            fulfillmentPayload: {
              mode: 'OTP_START_END',
              rideStartOtp: 'DUMMY-UNVERIFIED',
            },
          } as any
        }
      />,
    );
    expect(queryByText('DUMMY-UNVERIFIED')).toBeNull();
    expect(queryByText('4-DIGIT RIDE START OTP')).toBeNull();
    expect(queryByText('TS-849201')).toBeNull();
    bindSyncAccount(null);
  });

  it.each(['EXPIRED', 'CANCELLED', 'COMPLETED'])(
    'historical %s record still never exposes unissued credential fields',
    status => {
      bindSyncAccount('synthetic-traveler', true);
      const { queryByText, getByText, unmount } = render(
        <BookingVoucherPass
          booking={
            {
              id: 'historical-booking',
              bookingReference: 'REF-HISTORICAL',
              status,
              currency: 'INR',
              priceSnapshotMinor: 12345,
              reservation: {
                id: 'historical-reservation',
                bookingRequestId: 'historical-booking',
                bookingReference: 'REF-HISTORICAL',
                status: 'COMPLETED',
              },
              service: { attributes: { vaultPin: 'DUMMY-HISTORICAL-RAW' } },
              fulfillmentPayload: {
                mode: 'VAULT_UNLOCK',
                vaultPin: 'DUMMY-HISTORICAL-PIN',
                wifiPassword: 'DUMMY-HISTORICAL-WIFI',
                qrReference: 'DUMMY-HISTORICAL-QR',
              },
            } as any
          }
        />,
      );
      expect(getByText('CHECK-IN CREDENTIAL UNAVAILABLE')).toBeTruthy();
      for (const value of [
        'DUMMY-HISTORICAL-RAW',
        'DUMMY-HISTORICAL-PIN',
        'DUMMY-HISTORICAL-WIFI',
        'DUMMY-HISTORICAL-QR',
      ])
        expect(queryByText(value)).toBeNull();
      unmount();
      bindSyncAccount(null);
    },
  );

  it('switches region currency in region.store and invokes vendor organization + time slot mutations', async () => {
    useRegionStore.getState().setRegionCode('US');
    expect(useRegionStore.getState().regionCode).toBe('US');
    expect(getRegionMeta(useRegionStore.getState().regionCode).currency).toBe(
      'USD',
    );

    const slotTree = render(
      <TimeSlotManagerSection
        selectedService={{
          id: 'svc-tour-1',
          businessId: 'biz-1',
          name: 'Morning Rafting',
          priceMinor: 120000,
          currency: 'INR',
          status: 'published',
          createdAt: '2026-12-01T00:00:00Z',
        }}
        selectedDateYmd="2026-12-10"
      />,
    );

    fireEvent.press(slotTree.getByText('Save / Publish Time Slot'));
    await waitFor(() => expect(mockUpsertSlots).toHaveBeenCalledTimes(1));

    const orgTree = render(<VendorOrganizationScreen />);
    expect(orgTree.getByDisplayValue('Kayon Hospitality Pvt Ltd')).toBeTruthy();
    fireEvent.press(orgTree.getByText('Save Organization Profile'));
    await waitFor(() => expect(mockUpdateOrg).toHaveBeenCalledTimes(1));
  });

  it('strips raw Prisma invocation and multi-line stack traces in normalizeApiError and stripInternalErrorTraces', () => {
    const rawPrismaErr = {
      response: {
        status: 500,
        data: {
          message:
            'Invalid `prisma.vendorAccount.findUnique()` invocation:\nEnvironment variable not found: AD_DATABASE_URL.\n  -->  schema.prisma:14\n    at Object.handle (/app/src/index.ts:22:5)',
        },
      },
    };

    const normalized = normalizeApiError(rawPrismaErr);
    expect(normalized.message).toBe(
      'Service temporarily unavailable. Please try again.',
    );
    expect(normalized.message).not.toContain('schema.prisma');
    expect(normalized.message).not.toContain('AD_DATABASE_URL');
    expect(normalized.message).not.toContain('prisma.');

    expect(
      stripInternalErrorTraces(
        'Error saving listing\n    at VendorService (/src/vendor.ts:10:2)',
      ),
    ).toBe('Service temporarily unavailable. Please try again.');
  });

  it('filters service types by business category, avoids dining fields on resort packages, and resolves relative upload URIs', () => {
    const resortTypes = getServiceTypeOptionsForCategory('resort').map(
      o => o.value,
    );
    expect(resortTypes).toEqual([
      'room',
      'package',
      'activity',
      'tour',
      'other',
    ]);
    expect(resortTypes).not.toContain('menu_item');
    expect(resortTypes).not.toContain('table');
    expect(resortTypes).not.toContain('rental_unit');

    const cabTypes = getServiceTypeOptionsForCategory('cab');
    expect(cabTypes[0].value).toBe('rental_unit');
    expect(cabTypes[0].label).toBe('Cab / Ride');

    expect(
      resolveMediaUri(
        '/uploads/profiles/test.webp',
        'https://wakeru.onrender.com/api/v1',
      ),
    ).toBe('https://wakeru.onrender.com/uploads/profiles/test.webp');

    const resortPackageTree = render(
      <ServiceFacilityForm
        serviceType="package"
        businessCategory="resort"
        attributes={{}}
        onChangeAttributes={jest.fn()}
      />,
    );
    expect(
      resortPackageTree.queryByText('CUISINE & DIETARY DETAILS'),
    ).toBeNull();

    const diningPackageTree = render(
      <ServiceFacilityForm
        serviceType="package"
        businessCategory="restaurant"
        attributes={{}}
        onChangeAttributes={jest.fn()}
      />,
    );
    expect(
      diningPackageTree.getByText('CUISINE & DIETARY DETAILS'),
    ).toBeTruthy();
  });

  it('uses MasterUnitDropdown instead of free-text input and selects standardized Master Units', () => {
    const onChangeUnit = jest.fn();
    const { getByLabelText, getByText } = render(
      <MasterUnitDropdown
        value="per night"
        onChange={onChangeUnit}
        serviceType="room"
        businessCategory="resort"
      />,
    );

    fireEvent.press(getByLabelText('Select master billing unit'));
    expect(getByText('Select Standardized Billing Unit')).toBeTruthy();
    fireEvent.press(getByText('per stay'));
    expect(onChangeUnit).toHaveBeenCalledWith('per stay');
  });

  it('renders VendorHomeCockpit Bento KPIs with safe BigInt wallet parsing and Live Listing preview', () => {
    const onAcceptBooking = jest.fn();
    const cockpitTree = render(
      <VendorHomeCockpit
        organization={{
          displayName: 'Kayon Hospitality',
          slug: 'kayon-hosp',
        }}
        businesses={[
          {
            id: 'biz-new-1',
            businessName: 'Kayon Forest Villa',
            category: 'resort',
            city: 'Ubud',
            kycState: 'APPROVED_LIVE',
            reviewCount: 0,
            isVerified: true,
          },
        ]}
        dashboardStats={{
          activeBookingsCount: 4,
          totalViews: 312,
        }}
        walletSummary={{
          vendorAccountId: 'va-1',
          currency: 'INR',
          walletBalanceMinor: '1250000',
          pendingEscrowMinor: '450000',
          isVerified: true,
          recentPayoutBatches: [],
        }}
        payoutsData={{
          vendorAccountId: 'va-1',
          regionCode: 'IN',
          payoutAccount: {
            id: 'payout-fixture',
            vendorAccountId: 'va-1',
            payoutCurrency: 'INR',
            payoutSchedule: 'weekly',
            isVerified: false,
          },
          summary: {
            currency: 'INR',
            walletBalanceMinor: '1250000',
            pendingEscrowMinor: '450000',
            balanceEvidence: 'recorded_ledger_only',
            providerVerificationStatus: 'review_required',
            financialOperationsStatus: 'review_required',
            reservationValueBasis:
              'recorded_reservation_prices_not_verified_payment',
            reservationValuesByCurrency: {
              completed: [],
              upcoming: [],
              month: [],
            },
            completedEarningsMinor: null,
            upcomingConfirmedMinor: null,
            monthEarningsMinor: null,
            completedCount: 0,
            upcomingCount: 0,
          },
          recentSettlements: [],
        }}
        pendingBookings={[
          {
            id: 'bk-p1',
            bookingReference: 'TS-9001',
            businessId: 'biz-new-1',
            travelerHash: 'th-1',
            travelerName: 'Aarav Mehta',
            serviceName: 'Canopy Suite',
            bookingDate: '2026-12-20',
            status: 'REQUESTED',
            priceSnapshotMinor: 850000,
            currency: 'INR',
            createdAt: '2026-12-03T10:00:00Z',
          },
        ]}
        onAcceptBooking={onAcceptBooking}
      />,
    );

    expect(cockpitTree.getByTestId('vendor-cockpit-bento-grid')).toBeTruthy();
    expect(
      cockpitTree.getByTestId('vendor-kpi-available-payout').props.children,
    ).toContain('12,500');
    expect(
      cockpitTree.getByTestId('vendor-kpi-escrow-held').props.children,
    ).toContain('4,500');
    expect(
      cockpitTree.getByTestId('vendor-kpi-active-bookings').props.children,
    ).toBe('4');
    expect(cockpitTree.getByText('APPROVED_LIVE')).toBeTruthy();
    expect(cockpitTree.getByText('Aarav Mehta')).toBeTruthy();

    fireEvent.press(cockpitTree.getByText('Accept'));
    expect(onAcceptBooking).toHaveBeenCalledTimes(1);

    fireEvent.press(cockpitTree.getByTestId('vendor-cockpit-preview-btn'));
    expect(cockpitTree.getByText('Live Traveler Card Preview')).toBeTruthy();
    expect(cockpitTree.getByText('New Listing')).toBeTruthy();
  });

  it('updates LiveListingPreviewBanner dynamically and shows New Listing draft badge when reviewCount === 0', () => {
    const previewTree = render(
      <LiveListingPreviewBanner
        businessName="Mountain Hearth Retreat"
        category="homestay"
        city="Manali"
        reviewCount={0}
        serviceName="Pinewood Attic Room"
        serviceType="room"
        basePriceMajor="4200"
        priceUnit="per night"
      />,
    );

    expect(previewTree.getByText('Private traveler preview')).toBeTruthy();
    expect(
      previewTree.getByText('Pinewood Attic Room', {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    expect(
      previewTree.getByText('New Listing', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      previewTree.getByText('Price unavailable', {
        includeHiddenElements: true,
      }),
    ).toBeTruthy();
    previewTree.rerender(
      <LiveListingPreviewBanner
        businessName="Mountain Hearth Retreat"
        category="homestay"
        city="Manali"
        reviewCount={0}
        serviceName="Pinewood Attic Room"
        serviceType="room"
        basePriceMajor="12.345"
        currency="KWD"
        priceUnit="per night"
      />,
    );
    expect(
      previewTree.getByText('KWD 12.345', { includeHiddenElements: true }),
    ).toBeTruthy();
    expect(
      previewTree.getByText('/per night', { includeHiddenElements: true }),
    ).toBeTruthy();
  });

  it('isolates BookingCard variant="vendor" with 2x2 spec grid, net payout, action pills, and no rideStartOtp', () => {
    const onAccept = jest.fn();
    const onMessage = jest.fn();
    const onPress = jest.fn();

    const vendorCardTree = render(
      <BookingCard
        variant="vendor"
        booking={{
          id: 'bk-vendor-1',
          bookingReference: 'WKR-8821',
          businessId: 'biz-1',
          businessCategory: 'stay',
          travelerHash: 'hash-1',
          travelerName: 'Riya Sharma',
          serviceName: 'Lakeview Cottage',
          bookingDate: '2026-12-24',
          guestCount: 2,
          paymentMode: 'ONLINE_ESCROW',
          tripId: 'trip-99',
          status: 'REQUESTED',
          priceSnapshotMinor: 1000000,
          currency: 'INR',
          priceBreakdown: {
            hostReceivesMinor: 920000,
          } as any,
          fulfillmentPayload: {
            rideStartOtp: '4829',
          } as any,
          createdAt: '2026-12-03T11:00:00Z',
        }}
        onAccept={onAccept}
        onMessage={onMessage}
        onPress={onPress}
      />,
    );

    expect(vendorCardTree.getByText('Riya Sharma')).toBeTruthy();
    expect(vendorCardTree.getByText('Verified Trip')).toBeTruthy();
    expect(vendorCardTree.getByText('ESCROW')).toBeTruthy();
    expect(vendorCardTree.getByText('NET PAYOUT')).toBeTruthy();
    expect(vendorCardTree.getByText(/9,200/)).toBeTruthy();
    expect(vendorCardTree.queryByText('4829')).toBeNull();
    expect(vendorCardTree.queryByText('rideStartOtp')).toBeNull();

    fireEvent.press(vendorCardTree.getByText('Confirm'));
    expect(onAccept).toHaveBeenCalledTimes(1);
    fireEvent.press(vendorCardTree.getByText('Message'));
    expect(onMessage).toHaveBeenCalledTimes(1);
    fireEvent.press(vendorCardTree.getByText('Details'));
    expect(onPress).toHaveBeenCalledTimes(1);

    const travelerCardTree = render(
      <BookingCard
        variant="traveler"
        booking={{
          id: 'bk-traveler-1',
          bookingReference: 'WKR-1111',
          businessId: 'biz-1',
          businessName: 'Kayon Resort',
          status: 'ACCEPTED',
          travelerHash: 'hash-2',
          bookingDate: '2026-12-25',
          priceSnapshotMinor: 500000,
          currency: 'INR',
          createdAt: '2026-12-03T11:00:00Z',
        }}
        onPress={jest.fn()}
      />,
    );
    expect(travelerCardTree.getByText('Kayon Resort')).toBeTruthy();
    expect(travelerCardTree.getByText('Voucher')).toBeTruthy();
  });
  it('renders saved JPY/KWD booking amounts exactly and missing payout/currency as unavailable', () => {
    const fixture = {
      id: 'bk-currency',
      bookingReference: 'SYNTHETIC',
      businessId: 'biz',
      businessName: 'Synthetic',
      travelerHash: 'hash',
      travelerName: 'Traveler',
      status: 'REQUESTED',
      bookingDate: '2026-12-25',
      priceSnapshotMinor: 20000,
      currency: 'JPY',
      createdAt: '2026-12-03T11:00:00Z',
    } as any;
    const voucher = render(<BookingVoucherPass booking={fixture} />);
    expect(voucher.getByText('JPY 20,000')).toBeTruthy();
    voucher.unmount();
    const traveler = render(
      <BookingCard
        variant="traveler"
        booking={{ ...fixture, currency: 'KWD', priceSnapshotMinor: 1234 }}
        onPress={jest.fn()}
      />,
    );
    expect(traveler.getByText('KWD 1.234')).toBeTruthy();
    traveler.unmount();
    const vendor = render(
      <BookingCard variant="vendor" booking={fixture} onPress={jest.fn()} />,
    );
    expect(vendor.getByText('Amount unavailable')).toBeTruthy(); // no authoritative host payout
    vendor.unmount();
    const sheet = render(
      <BookingRequestSheet
        booking={{ ...fixture, currency: undefined }}
        visible
        onClose={jest.fn()}
        onAction={jest.fn()}
      />,
    );
    expect(sheet.getByText('Amount unavailable')).toBeTruthy();
  });
});
