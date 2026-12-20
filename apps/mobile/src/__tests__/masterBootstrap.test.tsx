import React from 'react';
import { Text } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { render, waitFor } from '@testing-library/react-native';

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
    BottomSheet: ({ visible, title, footer, children, testID }: any) =>
      visible
        ? ReactMock.createElement(
            View,
            { testID },
            title ? ReactMock.createElement(RNText, null, title) : null,
            children,
            footer,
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

jest.mock('../providers/ThemeProvider', () => ({
  useTheme: () => ({
    isDark: false,
    colors: {
      primary: '#2563EB',
      primaryBg: '#EFF6FF',
      primaryBorder: '#BFDBFE',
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
      accentOn: '#FFFFFF',
    },
  }),
}));

jest.mock('@react-native-community/datetimepicker', () => () => null);
jest.mock('expo-image-picker', () => ({
  launchImageLibraryAsync: jest.fn(),
  MediaTypeOptions: { Images: 'Images' },
}));
jest.mock('../utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    selection: jest.fn(),
    success: jest.fn(),
  },
}));
jest.mock('../stores/auth.store', () => ({
  useAuthStore: (sel: (s: any) => any) =>
    sel({ user: { id: 'user-1', roles: ['customer', 'vendor'] } }),
}));
jest.mock('../services/local/offlineVoucherVault', () => ({
  offlineVoucherVault: { saveVoucher: jest.fn(), getVoucher: jest.fn() },
}));
jest.mock('../services/api/users.api', () => ({
  usersApi: { uploadProfilePicture: jest.fn() },
}));

const mockGetBootstrap = jest.fn();
jest.mock('../services/api/local', () => ({
  localDiscoverApi: {},
  localVendorApi: {},
  localAdminApi: {},
  localServicesApi: { getServiceTypes: jest.fn() },
  localMasterApi: {
    getBootstrap: (...args: any[]) => mockGetBootstrap(...args),
    getDiscoverFilters: jest.fn(),
    getCategories: jest.fn().mockResolvedValue({ data: [] }),
    getAmenities: jest.fn().mockResolvedValue({ data: [] }),
    getDestinations: jest.fn().mockResolvedValue({ data: [] }),
    getBlueprints: jest.fn().mockResolvedValue({ data: [] }),
    getBlueprintBySlug: jest.fn().mockResolvedValue({ data: null }),
  },
}));

import { MMKVStorage } from '../core/storage/MMKVStorage';
import {
  buildMasterLookupIndex,
  filterActiveSorted,
  getOfflineMasterBootstrapFallback,
  resolveMasterLabel,
} from '../constants/masterFallback';
import { useRegionStore } from '../stores/region.store';
import { useMasterBootstrap } from '../hooks/useLocal';
import {
  ExploreFilterSheet,
  DEFAULT_EXPLORE_FILTERS,
} from '../app/(app)/explore/components/ExploreFilterSheet';
import { KycVerificationModal } from '../app/(app)/vendor/business/components/KycVerificationModal';

function makeQueryClient() {
  return createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

describe('Master Bootstrap, 304 MMKV Cache, Soft-Deprecation & Localization', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (MMKVStorage as any).__store.clear();
    useRegionStore.setState({ regionCode: 'IN' } as any);
  });

  it('resolves translations accurately via resolveMasterLabel with locale & base language fallback', () => {
    const entry = {
      name: 'WiFi',
      label: 'High-Speed WiFi',
      translations: { hi: 'वाईफ़ाई', es: 'Wi-Fi Gratis' },
    };
    expect(resolveMasterLabel(entry, 'hi-IN')).toBe('वाईफ़ाई');
    expect(resolveMasterLabel(entry, 'hi')).toBe('वाईफ़ाई');
    expect(resolveMasterLabel(entry, 'es-MX')).toBe('Wi-Fi Gratis');
    expect(resolveMasterLabel(entry, 'de-DE')).toBe('High-Speed WiFi');
  });

  it('filters active sorted items while keeping soft-deprecated entries resolvable in allOptionsById', () => {
    const base = getOfflineMasterBootstrapFallback('IN');
    base.amenities = [
      { id: 'wifi', slug: 'wifi', name: 'WiFi', isActive: true, sortOrder: 2 },
      {
        id: 'fax',
        slug: 'fax_machine',
        name: 'Legacy Fax Machine',
        isActive: false,
        sortOrder: 1,
      },
      { id: 'pool', slug: 'pool', name: 'Pool', isActive: true, sortOrder: 1 },
    ];
    const active = filterActiveSorted(base.amenities);
    expect(active.map(a => a.slug)).toEqual(['pool', 'wifi']);

    const index = buildMasterLookupIndex(base);
    expect(index['amenities:fax_machine']).toBeDefined();
    expect(index['amenities:fax_machine'].isActive).toBe(false);
    expect(index['amenities:fax_machine'].label).toBe('Legacy Fax Machine');
  });

  it('handles 304 Not Modified cleanly from stored MMKV cache and sends If-None-Match', async () => {
    const seededPayload = getOfflineMasterBootstrapFallback('IN');
    seededPayload.version = 'v-cached-123';
    seededPayload.discoverFilters.categoryFilters.DATE_RANGE.push({
      id: 'infinity_pool',
      slug: 'infinity_pool',
      label: 'Infinity Edge Pool',
      icon: 'waves',
      isActive: true,
      sortOrder: 99,
    });

    (MMKVStorage as any).__store.set(
      'wakeru:master_bootstrap:IN',
      JSON.stringify({
        etag: '"master-IN-v-cached-123"',
        updatedAt: Date.now() - 1000,
        payload: seededPayload,
      }),
    );

    mockGetBootstrap.mockResolvedValueOnce({
      status: 304,
      data: {},
      headers: { etag: '"master-IN-v-cached-123"' },
    });

    let capturedVersion = '';
    let hasCustomAmenity = false;
    function Probe() {
      const { version, discoverFilters } = useMasterBootstrap('IN');
      capturedVersion = version;
      hasCustomAmenity = discoverFilters.categoryFilters.DATE_RANGE.some(
        a => a.id === 'infinity_pool',
      );
      return <Text>{version}</Text>;
    }

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <Probe />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(mockGetBootstrap).toHaveBeenCalledWith(
        'IN',
        '"master-IN-v-cached-123"',
      );
    });
    expect(capturedVersion).toBe('v-cached-123');
    expect(hasCustomAmenity).toBe(true);
  });

  it('renders backend-injected filter options in ExploreFilterSheet and region-specific KYC docs in KycVerificationModal', async () => {
    const customPayload = getOfflineMasterBootstrapFallback('US');
    customPayload.version = 'us-live-2';
    customPayload.discoverFilters.categoryFilters.DATE_RANGE = [
      {
        id: 'ev_valet',
        slug: 'ev_valet',
        label: 'EV Charger Valet',
        icon: 'zap',
        isActive: true,
        sortOrder: 1,
      },
    ];
    mockGetBootstrap.mockResolvedValue({
      status: 200,
      data: { success: true, data: customPayload },
      headers: { etag: '"master-US-us-live-2"' },
    });

    useRegionStore.setState({ regionCode: 'US' } as any);
    const qc = makeQueryClient();

    const filterTree = render(
      <QueryClientProvider client={qc}>
        <ExploreFilterSheet
          visible
          onClose={jest.fn()}
          filters={{ ...DEFAULT_EXPLORE_FILTERS, category: 'stay' }}
          onUpdateFilters={jest.fn()}
          onResetFilters={jest.fn()}
          isNearbyMode
          resultsCount={3}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(filterTree.getByText('EV Charger Valet')).toBeTruthy();
      expect(filterTree.getByText('< $75')).toBeTruthy();
    });

    const kycTree = render(
      <QueryClientProvider client={qc}>
        <KycVerificationModal
          visible
          businessName="Hudson Stay"
          category="hotel"
          onClose={jest.fn()}
          onSubmit={jest.fn()}
        />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(kycTree.getByText('EIN / State Seller Permit')).toBeTruthy();
      expect(kycTree.queryByText('FSSAI Food License')).toBeNull();
    });
  });
});
