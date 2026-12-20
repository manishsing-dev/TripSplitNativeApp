import React from 'react';
import { Text } from 'react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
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
      getNumber: jest.fn(),
      setNumber: jest.fn(),
      getBoolean: jest.fn(),
      setBoolean: jest.fn(),
      deleteItem: jest.fn((k: string) => store.delete(k)),
      clearAll: jest.fn(() => store.clear()),
    },
  };
});

jest.mock('../stores/auth.store', () => ({
  useAuthStore: (sel: (s: any) => any) =>
    sel({ user: { id: 'user-1', roles: ['customer', 'vendor'] } }),
}));
jest.mock('../services/local/offlineVoucherVault', () => ({
  offlineVoucherVault: { saveVoucher: jest.fn(), getVoucher: jest.fn() },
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
      danger: '#DC2626',
    },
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

const mockGetGeoCountries = jest.fn();
const mockGetGeoStates = jest.fn();
const mockGetGeoCities = jest.fn();
const mockGetFxRates = jest.fn();

jest.mock('../services/api/local', () => ({
  localDiscoverApi: {},
  localVendorApi: {},
  localAdminApi: {},
  localServicesApi: { getServiceTypes: jest.fn() },
  localMasterApi: {
    getGeoCountries: (...args: any[]) => mockGetGeoCountries(...args),
    getGeoStates: (...args: any[]) => mockGetGeoStates(...args),
    getGeoCities: (...args: any[]) => mockGetGeoCities(...args),
    getFxRates: (...args: any[]) => mockGetFxRates(...args),
    getDestinations: jest.fn().mockResolvedValue({ data: [] }),
    getBootstrap: jest.fn().mockResolvedValue({ status: 304, data: {} }),
  },
}));

import { MMKVStorage } from '../core/storage/MMKVStorage';
import { useMasterFxRates } from '../hooks/useLocal';
import {
  LocationCascadingPicker,
  type CascadingLocationSelection,
} from '../components/local/LocationCascadingPicker';

function makeQueryClient() {
  return createTestQueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

describe('Mobile Geo Cascading Picker & Offline FX Rates', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (MMKVStorage as any).__store.clear();
  });

  it('cascades Country -> State -> City selection with auto lat/lng coordinates', async () => {
    mockGetGeoCountries.mockResolvedValue({
      data: [
        {
          iso2: 'IN',
          name: 'India',
          phoneCode: '+91',
          currency: 'INR',
          emoji: '🇮🇳',
        },
        {
          iso2: 'US',
          name: 'United States',
          phoneCode: '+1',
          currency: 'USD',
          emoji: '🇺🇸',
        },
      ],
    });
    mockGetGeoStates.mockImplementation(async (iso2: string) => ({
      data:
        iso2 === 'US'
          ? [{ countryIso2: 'US', stateCode: 'CA', name: 'California' }]
          : [{ countryIso2: 'IN', stateCode: 'HP', name: 'Himachal Pradesh' }],
    }));
    mockGetGeoCities.mockImplementation(
      async (iso2: string, stateCode: string) => ({
        data:
          iso2 === 'US' && stateCode === 'CA'
            ? [
                {
                  countryIso2: 'US',
                  stateCode: 'CA',
                  stateName: 'California',
                  name: 'San Francisco',
                  lat: 37.77493,
                  lng: -122.41942,
                },
              ]
            : [],
      }),
    );

    const selections: CascadingLocationSelection[] = [];
    function Harness() {
      const [loc, setLoc] = React.useState<CascadingLocationSelection>({
        country: 'India',
        countryIso2: 'IN',
        state: 'Himachal Pradesh',
        stateCode: 'HP',
        city: 'Manali',
      });
      return (
        <LocationCascadingPicker
          country={loc.country}
          countryIso2={loc.countryIso2}
          state={loc.state}
          stateCode={loc.stateCode}
          city={loc.city}
          onChange={next => {
            selections.push(next);
            setLoc(next);
          }}
        />
      );
    }

    const tree = render(
      <QueryClientProvider client={makeQueryClient()}>
        <Harness />
      </QueryClientProvider>,
    );

    fireEvent.press(tree.getByTestId('geo-picker-country-trigger'));
    await waitFor(() => expect(tree.getByText('United States')).toBeTruthy());
    fireEvent.press(tree.getByText('United States'));

    await waitFor(() => expect(tree.getByText('California')).toBeTruthy());
    fireEvent.press(tree.getByText('California'));

    await waitFor(() => expect(tree.getByText('San Francisco')).toBeTruthy());
    fireEvent.press(tree.getByText('San Francisco'));

    const latest = selections[selections.length - 1];
    expect(latest).toEqual({
      country: 'United States',
      countryIso2: 'US',
      state: 'California',
      stateCode: 'CA',
      city: 'San Francisco',
      lat: 37.77493,
      lng: -122.41942,
    });
  });

  it('persists FX rates in MMKV and gracefully serves cached rates when offline', async () => {
    (MMKVStorage as any).__store.set(
      'wakeru:master_fx:INR',
      JSON.stringify({
        base: 'INR',
        date: '2026-12-03',
        source: 'frankfurter',
        stale: false,
        fetchedAt: '2026-12-03T10:00:00.000Z',
        rates: { INR: 1, USD: 0.0118 },
      }),
    );

    mockGetFxRates.mockRejectedValueOnce(new Error('Offline'));

    let resolvedUsd = 0;
    function FxProbe() {
      const { data } = useMasterFxRates('INR', ['USD']);
      resolvedUsd = data?.rates?.USD || 0;
      return <Text>{String(resolvedUsd)}</Text>;
    }

    render(
      <QueryClientProvider client={makeQueryClient()}>
        <FxProbe />
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(resolvedUsd).toBe(0.0118);
    });
  });
});
