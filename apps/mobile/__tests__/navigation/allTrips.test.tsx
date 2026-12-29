import React from 'react';
import { Text, View } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { ThemeProvider } from '@tripsplit/design-system';
import { router, useLocalSearchParams } from 'expo-router';

import AllTripsScreen from '../../src/app/(app)/trips';
import { ErrorBoundary } from '../../src/components/ui/ErrorBoundary';
import { useMyTrips } from '../../src/hooks';
import { mapTripToCardUI } from '../../src/mappers/trip.mapper';
import {
  flushPendingNavigations,
  navigate,
  navigationRef,
  reset,
} from '../../src/navigation/navigationRef';
import { mapPathToRoute } from '../../src/navigation/route-mapper';

jest.mock('@react-navigation/native', () => ({
  createNavigationContainerRef: () => ({
    isReady: () => false,
    navigate: () => undefined,
    reset: () => undefined,
    canGoBack: () => false,
    goBack: () => undefined,
  }),
}));

jest.mock('react-native-reanimated', () => {
  const { View: RNView, Text: RNText } = require('react-native');
  return {
    __esModule: true,
    default: {
      View: RNView,
      Text: RNText,
      createAnimatedComponent: <T extends React.ComponentType<any>>(Comp: T) =>
        Comp,
    },
    View: RNView,
    Text: RNText,
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    withTiming: (v: number) => v,
  };
});

jest.mock('expo-router', () => ({
  router: {
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  useLocalSearchParams: jest.fn(() => ({})),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: () => null,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('../../src/components/ui/BottomSheet', () => ({
  BottomSheet: ({ visible, children, footer }: any) =>
    visible ? (
      <>
        {children}
        {footer}
      </>
    ) : null,
}));

jest.mock('../../src/components/ui/GlobalBackground', () => ({
  GlobalBackground: ({ children }: { children: React.ReactNode }) => {
    const { View: RNView } = require('react-native');
    return <RNView style={{ flex: 1 }}>{children}</RNView>;
  },
}));

jest.mock('../../src/components/common/AppIcon', () => {
  return function MockAppIcon({ name }: { name: string }) {
    const { Text: RNText } = require('react-native');
    return <RNText>{name}</RNText>;
  };
});

jest.mock('../../src/components/common/GlobalLoader', () => {
  return function MockGlobalLoader() {
    const { View: RNView } = require('react-native');
    return <RNView testID="global-loader" />;
  };
});

jest.mock('../../src/utils/haptics', () => ({
  haptics: {
    light: jest.fn(),
    medium: jest.fn(),
    heavy: jest.fn(),
    selection: jest.fn(),
  },
  default: {
    light: jest.fn(),
  },
}));

jest.mock('../../src/services/analytics', () => ({
  analytics: {
    logEvent: jest.fn(),
    logError: jest.fn(),
    setUserId: jest.fn(),
  },
}));

jest.mock('../../src/hooks', () => ({
  useMyTrips: jest.fn(),
}));

const mockedUseMyTrips = useMyTrips as jest.Mock;
const mockedUseLocalSearchParams = useLocalSearchParams as jest.Mock;

function renderWithTheme(ui: React.ReactElement) {
  return render(<ThemeProvider mode="dark">{ui}</ThemeProvider>);
}

describe('P0: All Trips route mapping', () => {
  it('routes /(app)/trips and /trips variants to the AllTrips stack screen', () => {
    expect(mapPathToRoute('/(app)/trips')).toEqual({
      name: 'AllTrips',
      params: undefined,
    });
    expect(mapPathToRoute('/trips')).toEqual({
      name: 'AllTrips',
      params: undefined,
    });
    expect(mapPathToRoute('/(app)/trips/index')).toEqual({
      name: 'AllTrips',
      params: undefined,
    });
    expect(mapPathToRoute('/trips/all?status=active')).toEqual({
      name: 'AllTrips',
      params: { status: 'active' },
    });
  });

  it('keeps the Trips bottom tab route and TripDetails dynamic route intact', () => {
    expect(mapPathToRoute('/(app)/(tabs)/trips')).toEqual({
      name: 'Tabs',
      params: { screen: 'TripsTab' },
    });
    expect(mapPathToRoute('/(app)/trips/abc-123')).toEqual({
      name: 'TripDetails',
      params: { id: 'abc-123' },
    });
    expect(mapPathToRoute('/(app)/trips/index')?.name).not.toBe('TripDetails');
  });
});

describe('P0: navigationRef ready queuing', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('queues navigate calls before navigator is ready and flushes them once ready', () => {
    let ready = false;
    jest.spyOn(navigationRef, 'isReady').mockImplementation(() => ready);
    const navSpy = jest
      .spyOn(navigationRef, 'navigate')
      .mockImplementation(() => undefined);

    navigate('AllTrips', { status: 'active' });
    expect(navSpy).not.toHaveBeenCalled();

    ready = true;
    flushPendingNavigations();

    expect(navSpy).toHaveBeenCalledTimes(1);
    expect(navSpy).toHaveBeenCalledWith('AllTrips', { status: 'active' });
  });

  it('replaces queued navigations when reset is queued before ready', () => {
    let ready = false;
    jest.spyOn(navigationRef, 'isReady').mockImplementation(() => ready);
    const navSpy = jest
      .spyOn(navigationRef, 'navigate')
      .mockImplementation(() => undefined);
    const resetSpy = jest
      .spyOn(navigationRef, 'reset')
      .mockImplementation(() => undefined);

    navigate('AllTrips');
    reset([{ name: 'Tabs' }], 0);
    expect(navSpy).not.toHaveBeenCalled();
    expect(resetSpy).not.toHaveBeenCalled();

    ready = true;
    flushPendingNavigations();

    expect(navSpy).not.toHaveBeenCalled();
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(resetSpy).toHaveBeenCalledWith({
      index: 0,
      routes: [{ name: 'Tabs' }],
    });
  });
});

describe('P0: mapTripToCardUI defensive guards', () => {
  it('handles null members, malformed dates, and missing fields without throwing', () => {
    const card = mapTripToCardUI({
      _id: undefined as unknown as string,
      title: '',
      members: null as unknown as any[],
      startDate: 'invalid-date',
      endDate: undefined as unknown as string,
      status: 'UNKNOWN' as any,
      totalBudget: Number.NaN,
      totalSpentBase: -20,
    } as any);

    expect(card.id).toBe('');
    expect(card.title).toBe('Untitled Trip');
    expect(card.status).toBe('planning');
    expect(card.memberCount).toBe(0);
    expect(card.memberAvatars).toEqual([]);
    expect(card.budgetDisplay).toBe('No Budget');
    expect(card.progressValue).toBe(0);
  });

  it('handles non-array members objects and null member elements', () => {
    const card = mapTripToCardUI({
      _id: 'trip-99',
      title: 'Ladakh Expedition',
      status: 'active',
      members: [null, { photoURL: 'https://example.com/a.jpg' }] as any,
      startDate: '2026-11-01T00:00:00.000Z',
      endDate: '2026-11-05T00:00:00.000Z',
      totalBudget: 10000,
      totalSpentBase: 4000,
    } as any);

    expect(card.id).toBe('trip-99');
    expect(card.statusLabel).toBe('Active Now');
    expect(card.memberCount).toBe(2);
    expect(card.memberAvatars).toEqual(['https://example.com/a.jpg']);
  });
});

describe('P0: AllTripsScreen rendering states', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedUseLocalSearchParams.mockReturnValue({});
  });

  it('renders skeleton loader cards while loading', () => {
    mockedUseMyTrips.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      error: null,
      refetch: jest.fn(),
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: jest.fn(),
      isFetchingNextPage: false,
    });

    const { getByTestId } = renderWithTheme(<AllTripsScreen />);
    expect(getByTestId('all-trips-skeleton-0')).toBeTruthy();
  });

  it('shows the active filter first, then offers Create Trip when all trips are empty', () => {
    mockedUseMyTrips.mockReturnValue({
      data: { pages: [{ trips: [], pagination: { page: 1, totalPages: 1 } }] },
      isLoading: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: jest.fn(),
      isFetchingNextPage: false,
    });

    const { getByText, getByTestId } = renderWithTheme(<AllTripsScreen />);
    expect(getByTestId('all-trips-filtered-empty')).toBeTruthy();
    expect(mockedUseMyTrips).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: 'active' }),
    );
    fireEvent.press(getByTestId('all-trips-reset-filters-btn'));
    expect(mockedUseMyTrips).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: undefined }),
    );
    expect(getByText('No trips yet')).toBeTruthy();

    fireEvent.press(getByTestId('all-trips-create-btn'));
    expect(router.push).toHaveBeenCalledWith('/(app)/create-trip');
  });

  it('renders error retry state when trip fetch fails and retries on press', () => {
    const refetchMock = jest.fn();
    mockedUseMyTrips.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('Network request failed'),
      refetch: refetchMock,
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: jest.fn(),
      isFetchingNextPage: false,
    });

    const { getByText, getByTestId } = renderWithTheme(<AllTripsScreen />);
    expect(getByText("Couldn't load trips")).toBeTruthy();
    expect(getByText('Network request failed')).toBeTruthy();

    fireEvent.press(getByTestId('all-trips-retry-btn'));
    expect(refetchMock).toHaveBeenCalledTimes(1);
  });

  it('renders trip cards and navigates to trip details cleanly', () => {
    mockedUseMyTrips.mockReturnValue({
      data: {
        pages: [
          {
            trips: [
              {
                _id: 'trip-1',
                title: 'Goa Winter Retreat',
                status: 'active',
                startDate: '2026-12-01T00:00:00.000Z',
                endDate: '2026-12-05T00:00:00.000Z',
                totalBudget: 20000,
                totalSpentBase: 5000,
                baseCurrency: 'INR',
                members: [{ _id: 'm1' }],
              },
            ],
            pagination: { page: 1, totalPages: 1 },
          },
        ],
      },
      isLoading: false,
      isError: false,
      error: null,
      refetch: jest.fn(),
      isFetching: false,
      hasNextPage: false,
      fetchNextPage: jest.fn(),
      isFetchingNextPage: false,
    });

    const { getByText, getByLabelText } = renderWithTheme(<AllTripsScreen />);
    expect(getByText('Goa Winter Retreat')).toBeTruthy();

    fireEvent.press(getByLabelText('Open trip Goa Winter Retreat'));
    expect(router.push).toHaveBeenCalledWith('/(app)/trips/trip-1');
  });

  it('renders ErrorBoundary fallback with retry button if a child throws on mount', () => {
    const consoleErrorSpy = jest
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);

    const Thrower = () => {
      throw new Error('Unexpected mount crash');
    };

    const { getByText, getByTestId } = renderWithTheme(
      <ErrorBoundary title="Unable to open All Trips">
        <Thrower />
      </ErrorBoundary>,
    );

    expect(getByText('Unable to open All Trips')).toBeTruthy();
    expect(getByTestId('error-boundary-retry')).toBeTruthy();
    consoleErrorSpy.mockRestore();
  });
});
