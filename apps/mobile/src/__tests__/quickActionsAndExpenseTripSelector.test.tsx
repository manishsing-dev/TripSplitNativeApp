import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { render, fireEvent } from '@testing-library/react-native';

const mockRouterPush = jest.fn();
const mockRouterBack = jest.fn();
const mockToastWarning = jest.fn();

jest.mock('expo-router', () => ({
  router: {
    push: (...args: any[]) => (mockRouterPush as any)(...args),
    replace: jest.fn(),
    back: (...args: any[]) => (mockRouterBack as any)(...args),
  },
  useRouter: () => ({
    push: (...args: any[]) => (mockRouterPush as any)(...args),
    replace: jest.fn(),
    back: (...args: any[]) => (mockRouterBack as any)(...args),
  }),
  useLocalSearchParams: () => ({}),
}));

jest.mock('react-native-reanimated', () => {
  const ReactMock = require('react');
  const { View: RNView } = require('react-native');
  const animChain: any = {
    delay: () => animChain,
    duration: () => animChain,
    springify: () => animChain,
  };
  return {
    __esModule: true,
    default: {
      View: ({ children, style, ...rest }: any) =>
        ReactMock.createElement(RNView, { style, ...rest }, children),
      createAnimatedComponent: (Comp: any) => Comp,
    },
    FadeInDown: animChain,
    FadeInRight: animChain,
    useSharedValue: (v: number) => ({ value: v }),
    useAnimatedStyle: (fn: () => any) => fn(),
    withSpring: (v: number) => v,
  };
});

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('../stores/auth.store', () => ({
  useAuthStore: () => ({
    user: { _id: 'user_1', id: 'user_1', displayName: 'Manish' },
  }),
}));

let mockTripsList: any[] = [];

const mockTripDetailsMap: Record<string, any> = {
  trip_in_1: {
    _id: 'trip_in_1',
    title: 'Goa Escape',
    status: 'active',
    baseCurrency: 'INR',
    stops: [
      {
        _id: 'stop_goa_1',
        name: 'Calangute',
        currency: 'INR',
        currentExchangeRate: 1,
      },
    ],
    members: [
      { userId: 'user_1', displayName: 'Manish', isActive: true },
      { userId: 'user_2', displayName: 'Riya', isActive: true },
    ],
  },
  trip_us_2: {
    _id: 'trip_us_2',
    title: 'NYC Food Crawl',
    status: 'planning',
    baseCurrency: 'USD',
    stops: [
      {
        _id: 'stop_nyc_1',
        name: 'Manhattan',
        currency: 'USD',
        currentExchangeRate: 1,
      },
    ],
    members: [
      { userId: 'user_1', displayName: 'Manish', isActive: true },
      { userId: 'user_3', displayName: 'Sam', isActive: true },
      { userId: 'user_4', displayName: 'Zoe', isActive: true },
    ],
  },
};

jest.mock('../hooks', () => ({
  useMyTrips: () => ({
    data: { pages: [{ trips: mockTripsList }] },
    isLoading: false,
  }),
  useTrip: (tripId: string) => ({
    data: mockTripDetailsMap[tripId] || null,
    isLoading: false,
  }),
  useCreateExpense: () => ({
    mutate: jest.fn(),
    isPending: false,
  }),
}));

jest.mock('../utils/toast', () => ({
  showToast: {
    warning: (...args: any[]) => (mockToastWarning as any)(...args),
    error: jest.fn(),
    success: jest.fn(),
    fromError: jest.fn(),
  },
}));

jest.mock('../components/ui/GlobalBackground', () => {
  const ReactMock = require('react');
  const { View: RNView } = require('react-native');
  return {
    GlobalBackground: ({ children }: any) =>
      ReactMock.createElement(RNView, null, children),
  };
});

jest.mock('../components/ui/GlassCard', () => {
  const ReactMock = require('react');
  const { View: RNView } = require('react-native');
  return {
    GlassCard: ({ children, style }: any) =>
      ReactMock.createElement(RNView, { style }, children),
  };
});

jest.mock('../components/ui/BottomSheet', () => {
  const ReactMock = require('react');
  const { View: RNView, Text: RNText } = require('react-native');
  return {
    BottomSheet: ({ visible, title, children, testID }: any) =>
      visible
        ? ReactMock.createElement(
            RNView,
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

jest.mock('../components/common/GlobalLoader', () => {
  const ReactMock = require('react');
  const { Text: RNText } = require('react-native');
  return function MockLoader() {
    return ReactMock.createElement(RNText, null, 'Loading');
  };
});

jest.mock('../components/map/LeafletMap', () => {
  const ReactMock = require('react');
  const { View: RNView } = require('react-native');
  return {
    LeafletMap: () => ReactMock.createElement(RNView, null),
  };
});

jest.mock('../components/expense/TagSelector', () => {
  const ReactMock = require('react');
  const { View: RNView } = require('react-native');
  return {
    TagSelector: () => ReactMock.createElement(RNView, null),
  };
});

jest.mock('../services/image/receiptImageService', () => ({
  receiptImageService: { captureReceipt: jest.fn(), pickReceipt: jest.fn() },
}));

jest.mock('expo-location', () => ({}));
jest.mock('expo-image-picker', () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true })),
}));

import AddExpenseScreen from '../app/(app)/trips/[id]/add-expense';
import QuickActionsScreen from '../app/(app)/quick-actions';

function renderWithQuery(ui: React.ReactElement) {
  const client = createTestQueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe('Add Expense Trip Selector & Quick Actions Fixes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockTripsList = [
      mockTripDetailsMap.trip_in_1,
      mockTripDetailsMap.trip_us_2,
    ];
  });

  it('defaults Add Expense (without tripId) to active trip, switches trips dynamically, and blocks when no trip exists', () => {
    const { getByTestId, queryAllByText, queryByText } = renderWithQuery(
      <AddExpenseScreen />,
    );

    // Defaults to most recent active trip (Goa Escape / INR / Manish + Riya)
    expect(getByTestId('selected-trip-title').props.children).toBe(
      'Goa Escape',
    );
    expect(queryAllByText(/Calangute.*INR/).length).toBeGreaterThan(0);
    expect(queryByText('Riya')).toBeTruthy();

    // Open selector & switch to NYC Food Crawl (USD / Sam + Zoe)
    fireEvent.press(getByTestId('adding-to-trip-selector'));
    expect(getByTestId('trip-selector-bottom-sheet')).toBeTruthy();
    fireEvent.press(getByTestId('trip-option-trip_us_2'));

    expect(getByTestId('selected-trip-title').props.children).toBe(
      'NYC Food Crawl',
    );
    expect(queryAllByText(/Manhattan.*USD/).length).toBeGreaterThan(0);
    expect(queryByText('Sam')).toBeTruthy();
    expect(queryByText('Zoe')).toBeTruthy();

    // Verify empty trips state prompts user & blocks progression
    mockTripsList = [];
    const emptyRender = renderWithQuery(<AddExpenseScreen />);
    expect(emptyRender.getByTestId('select-trip-first-prompt')).toBeTruthy();
    expect(emptyRender.getByTestId('create-trip-shortcut')).toBeTruthy();

    fireEvent.press(emptyRender.getByText('Continue'));
    expect(mockToastWarning).toHaveBeenCalledWith(
      'Select a Trip First',
      expect.any(String),
    );
  });

  it('blocks empty or whitespace-only expense titles without advancing or saving', () => {
    const { getByPlaceholderText, getByText, queryByText } = renderWithQuery(
      <AddExpenseScreen />,
    );

    fireEvent.press(getByText('Continue'));
    expect(mockToastWarning).toHaveBeenLastCalledWith(
      'Missing Title',
      'Please enter what this expense was for.',
    );
    expect(queryByText('How do you want to split it?')).toBeNull();

    fireEvent.changeText(
      getByPlaceholderText('e.g., Desert Safari, Hotel Taj'),
      '   ',
    );
    fireEvent.press(getByText('Continue'));
    expect(mockToastWarning).toHaveBeenLastCalledWith(
      'Missing Title',
      'Please enter what this expense was for.',
    );
    expect(queryByText('How do you want to split it?')).toBeNull();
  });

  it('routes Quick Actions Preferences -> /appearance, Privacy -> /privacy, and Add Expense -> /expenses/create', () => {
    const { getByTestId } = renderWithQuery(<QuickActionsScreen />);

    fireEvent.press(getByTestId('quick-tool-preferences'));
    expect(mockRouterPush).toHaveBeenCalledWith('/appearance');

    fireEvent.press(getByTestId('quick-tool-privacy'));
    expect(mockRouterPush).toHaveBeenCalledWith('/privacy');

    fireEvent.press(getByTestId('quick-action-add-expense'));
    expect(mockRouterPush).toHaveBeenCalledWith('/expenses/create');
  });
});
