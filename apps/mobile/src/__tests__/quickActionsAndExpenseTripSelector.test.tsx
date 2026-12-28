import React from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { createTestQueryClient } from '../../test-utils/queryClient';
import { render, fireEvent } from '@testing-library/react-native';

const mockRouterPush = jest.fn();
const mockRouterBack = jest.fn();
const mockToastWarning = jest.fn();
const mockCreateExpense = jest.fn();
const mockUpdateExpense = jest.fn();
const mockConfirm = jest.fn();
let mockRouteParams: any = {};
let mockExpense: any;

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
  useLocalSearchParams: () => mockRouteParams,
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

jest.mock('../stores/auth.store', () => {
  const state = {
    user: { _id: 'user_1', id: 'user_1', displayName: 'Manish' },
  };
  const useAuthStore = Object.assign(
    (selector?: (value: typeof state) => unknown) =>
      selector ? selector(state) : state,
    { getState: () => state },
  );
  return { useAuthStore };
});
jest.mock('../stores/region.store', () => {
  const state = { regionCode: 'IN' };
  const useRegionStore = Object.assign(
    (selector: any) => (selector ? selector(state) : state),
    { getState: () => state },
  );
  return { useRegionStore };
});
jest.mock('../db/sessionEpoch', () => ({
  getSyncAccountId: () => 'user_1',
  getSessionEpoch: () => 1,
  onSyncAccountChange: () => () => {},
}));
const mockRecentTrip = jest.fn(),
  mockRecentExpenses = jest.fn();
jest.mock('../services/api/trips.api', () => ({
  tripsApi: { getTrip: (...args: any[]) => mockRecentTrip(...args) },
}));
jest.mock('../services/api/expenses.api', () => ({
  expensesApi: {
    getTripExpenses: (...args: any[]) => mockRecentExpenses(...args),
  },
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
    mutate: mockCreateExpense,
    isPending: false,
  }),
  useUpdateExpense: () => ({ mutate: mockUpdateExpense, isPending: false }),
  useExpense: () => ({ data: mockExpense, isLoading: false }),
}));

jest.mock('../utils/dialog', () => ({
  showConfirmDialog: (...args: any[]) => mockConfirm(...args),
  appAlert: jest.fn(),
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
import EditExpenseScreen from '../app/(app)/trips/[id]/edit-expense';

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
    mockRouteParams = {};
    mockExpense = undefined;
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

  it('renders IDR 20,000 → INR 100 and sends one explicit current stop review', () => {
    const foreign = {
      ...mockTripDetailsMap.trip_in_1,
      _id: 'foreign-trip',
      stops: [
        {
          _id: '65f000000000000000000777',
          name: 'Bali',
          currency: 'IDR',
          currentExchangeRate: 0.005,
        },
      ],
    };
    mockTripDetailsMap[foreign._id] = foreign;
    mockTripsList = [foreign];
    const ui = renderWithQuery(
      <AddExpenseScreen initialTripId={foreign._id} />,
    );
    fireEvent.changeText(ui.getByPlaceholderText('0.00'), '20000');
    fireEvent.changeText(
      ui.getByPlaceholderText('e.g., Desert Safari, Hotel Taj'),
      'Synthetic fare',
    );
    expect(ui.queryByText(/100 INR/)).toBeTruthy();
    fireEvent.press(ui.getByText('Continue'));
    fireEvent.press(ui.getByText('Continue'));
    fireEvent.press(ui.getByText('Save Expense'));
    expect(mockCreateExpense).toHaveBeenCalledTimes(1);
    const payload = mockCreateExpense.mock.calls[0][0];
    expect(payload).toMatchObject({
      tripId: foreign._id,
      stopId: foreign.stops[0]._id,
      amountLocal: 20000,
      currency: 'IDR',
      expectedStopRate: {
        localCurrency: 'IDR',
        baseCurrency: 'INR',
        exchangeRate: 0.005,
      },
    });
    expect(payload).not.toHaveProperty('baseCurrency');
    expect(payload).not.toHaveProperty('exchangeRateUsed');
  });

  it('blocks old foreign parity before review and does not silently create an expense', () => {
    const foreign = {
      ...mockTripDetailsMap.trip_in_1,
      _id: 'ambiguous-trip',
      stops: [
        {
          _id: '65f000000000000000000777',
          name: 'Bali',
          currency: 'IDR',
          currentExchangeRate: 1,
        },
      ],
    };
    mockTripDetailsMap[foreign._id] = foreign;
    mockTripsList = [foreign];
    const ui = renderWithQuery(
      <AddExpenseScreen initialTripId={foreign._id} />,
    );
    fireEvent.changeText(ui.getByPlaceholderText('0.00'), '20000');
    fireEvent.changeText(
      ui.getByPlaceholderText('e.g., Desert Safari, Hotel Taj'),
      'Synthetic fare',
    );
    expect(ui.queryByText(/Base amount unavailable/)).toBeTruthy();
    fireEvent.press(ui.getByText('Continue'));
    expect(mockConfirm).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Review the stored 1:1 rate' }),
    );
    expect(mockCreateExpense).not.toHaveBeenCalled();
    expect(ui.queryByText('Save Expense')).toBeNull();
  });

  it('historical notes-only edit omits amount, payer and split even when the stop rate changed', () => {
    const foreign = {
      ...mockTripDetailsMap.trip_in_1,
      _id: 'historical-trip',
      stops: [
        {
          _id: '65f000000000000000000777',
          name: 'Bali',
          currency: 'IDR',
          currentExchangeRate: 0.006,
        },
      ],
    };
    mockTripDetailsMap[foreign._id] = foreign;
    mockRouteParams = { id: foreign._id, expenseId: 'historical-expense' };
    mockExpense = {
      _id: 'historical-expense',
      tripId: foreign._id,
      stopId: foreign.stops[0]._id,
      title: 'Original fare',
      category: 'food',
      amountLocal: 20000,
      amountBase: 100,
      localCurrency: 'IDR',
      baseCurrency: 'INR',
      exchangeRateUsed: 0.005,
      paidBy: 'user_1',
      date: '2026-12-24T00:00:00Z',
      splitMethod: 'equal',
      splits: [{ userId: 'user_1' }, { userId: 'user_2' }],
    };
    const ui = renderWithQuery(<EditExpenseScreen />);
    expect(ui.queryByText(/Original 100 INR/)).toBeTruthy();
    fireEvent.changeText(
      ui.getByPlaceholderText('Add any extra details...'),
      'Synthetic note',
    );
    fireEvent.press(ui.getByText('Continue'));
    fireEvent.press(ui.getByText('Continue'));
    fireEvent.press(ui.getByText('Save Expense'));
    const payload = mockUpdateExpense.mock.calls[0][0].data;
    expect(payload.notes).toBe('Synthetic note');
    expect(payload).not.toHaveProperty('amountLocal');
    expect(payload).not.toHaveProperty('paidBy');
    expect(payload).not.toHaveProperty('split');
  });

  it('booking draft only prefills actual matching stop denomination and clears on a currency switch', () => {
    const bookingTrip = {
      ...mockTripDetailsMap.trip_in_1,
      _id: 'booking-trip',
      stops: [
        {
          _id: '65f000000000000000000777',
          name: 'Goa',
          currency: 'INR',
          currentExchangeRate: 1,
        },
        {
          _id: '65f000000000000000000778',
          name: 'Bali',
          currency: 'IDR',
          currentExchangeRate: 0.005,
        },
      ],
    };
    mockTripDetailsMap[bookingTrip._id] = bookingTrip;
    mockTripsList = [bookingTrip];
    mockRouteParams = {
      id: bookingTrip._id,
      presetTitle: 'Synthetic booking',
      bookingDraft: 'true',
      bookingCurrency: 'IDR',
      bookingAmountMinor: '2000000',
    };
    const ui = renderWithQuery(<AddExpenseScreen />);
    expect(ui.getByPlaceholderText('0.00').props.value).toBe('');
    expect(ui.queryByText(/Saved booking currency is IDR/)).toBeTruthy();
    fireEvent.press(ui.getByLabelText('Bali · IDR'));
    expect(ui.getByPlaceholderText('0.00').props.value).toBe('20000.00');
    expect(ui.queryByText(/100 INR/)).toBeTruthy();
    fireEvent.press(ui.getByLabelText('Goa · INR'));
    expect(ui.getByPlaceholderText('0.00').props.value).toBe('');
    expect(mockCreateExpense).not.toHaveBeenCalled();
  });

  it('unlabelled legacy preset amount or unsupported booking currency never becomes a nominal expense', () => {
    mockRouteParams = {
      id: 'trip_in_1',
      presetTitle: 'Old booking',
      presetAmount: '200',
    };
    const legacy = renderWithQuery(<AddExpenseScreen />);
    expect(legacy.getByPlaceholderText('0.00').props.value).toBe('');
    expect(
      legacy.queryByText(/Booking price or currency unavailable/),
    ).toBeTruthy();
    legacy.unmount();
    mockRouteParams = {
      id: 'trip_in_1',
      presetTitle: 'Unknown booking',
      bookingDraft: 'true',
      bookingCurrency: 'ZZZ',
      bookingAmountMinor: '2000000',
    };
    const unknown = renderWithQuery(<AddExpenseScreen />);
    expect(unknown.getByPlaceholderText('0.00').props.value).toBe('');
  });

  it('routes Quick Actions Preferences -> /appearance, Privacy -> /privacy, and Add Expense -> /expenses/create', () => {
    const { getByTestId } = renderWithQuery(<QuickActionsScreen />);

    fireEvent.press(getByTestId('quick-tool-search'));
    expect(mockRouterPush).toHaveBeenCalledWith('/search');
    fireEvent.press(getByTestId('quick-tool-preferences'));
    expect(mockRouterPush).toHaveBeenCalledWith('/appearance');

    fireEvent.press(getByTestId('quick-tool-privacy'));
    expect(mockRouterPush).toHaveBeenCalledWith('/privacy');

    fireEvent.press(getByTestId('quick-action-add-expense'));
    expect(mockRouterPush).toHaveBeenCalledWith('/expenses/create');
  });
  it('loads own recent expense explicitly and applies equal participants without amount or auto-submit', async () => {
    mockRouteParams = { id: 'trip_in_1' };
    mockRecentTrip.mockResolvedValue({
      success: true,
      data: {
        trip: {
          ...mockTripDetailsMap.trip_in_1,
          members: mockTripDetailsMap.trip_in_1.members.map((member: any) => ({
            ...member,
            role: 'member',
          })),
        },
      },
    });
    mockRecentExpenses.mockResolvedValue({
      success: true,
      data: {
        expenses: [
          {
            _id: 'recent-expense',
            tripId: 'trip_in_1',
            paidBy: 'user_1',
            title: 'Recent Dinner',
            category: 'food',
            date: '2026-12-26',
            amountLocal: 999,
            splitMethod: 'equal',
            splits: [{ userId: 'user_1' }, { userId: 'user_2' }],
          },
        ],
      },
    });
    const ui = renderWithQuery(<AddExpenseScreen />);
    expect(mockRecentExpenses).not.toHaveBeenCalled();
    fireEvent.press(ui.getByText('Show my recent entries'));
    await ui.findByText('Recent Dinner · food');
    fireEvent.press(ui.getByText('Also use equal split'));
    expect(
      ui.getByPlaceholderText('e.g., Desert Safari, Hotel Taj').props.value,
    ).toBe('Recent Dinner');
    expect(ui.getByPlaceholderText('0.00').props.value).toBe('');
    expect(mockCreateExpense).not.toHaveBeenCalled();
  });
});
